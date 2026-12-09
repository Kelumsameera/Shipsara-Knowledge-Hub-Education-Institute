import {
  AbortMultipartUploadCommand, CompleteMultipartUploadCommand, CreateMultipartUploadCommand, DeleteObjectCommand,
  GetObjectCommand, HeadObjectCommand, ListMultipartUploadsCommand, ListObjectsV2Command, ListPartsCommand, PutObjectCommand, S3Client, UploadPartCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createReadStream, statSync } from 'node:fs';
import { createHash } from 'node:crypto';

/**
 * Durable private object storage on any S3-compatible service (Cloudflare R2, Backblaze B2, AWS S3, MinIO).
 * Configured only through server environment variables; credentials never reach the browser — the browser
 * receives short-lived presigned URLs for single operations.
 *
 *   S3_ENDPOINT            e.g. https://<account>.r2.cloudflarestorage.com (omit for AWS)
 *   S3_REGION              e.g. auto (R2) / us-east-005 (B2) / ap-south-1
 *   S3_BUCKET              private bucket (no public access)
 *   S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY
 *   S3_FORCE_PATH_STYLE    "true" for MinIO/B2-style endpoints
 */
export type ObjectStore = {
  bucket: string;
  createMultipart(key: string, contentType: string): Promise<string>;
  signPart(key: string, uploadId: string, partNumber: number, expiresSec?: number): Promise<string>;
  listParts(key: string, uploadId: string): Promise<{ partNumber: number; etag: string; size: number }[]>;
  completeMultipart(key: string, uploadId: string, parts: { partNumber: number; etag: string }[]): Promise<void>;
  abortMultipart(key: string, uploadId: string): Promise<void>;
  head(key: string): Promise<{ size: number; contentType?: string; metadata: Record<string, string> } | null>;
  signGet(key: string, opts?: { expiresSec?: number; contentType?: string; downloadName?: string }): Promise<string>;
  putFile(key: string, file: string, contentType: string, metadata?: Record<string, string>): Promise<void>;
  putJson(key: string, value: unknown): Promise<void>;
  getJson<T>(key: string): Promise<T | null>;
  getStream(key: string): Promise<NodeJS.ReadableStream>;
  list(prefix: string): Promise<{ key: string; size: number; lastModified?: Date }[]>;
  remove(key: string): Promise<void>;
  listMultipart(prefix: string): Promise<{ key: string; uploadId: string; initiated?: Date }[]>;
  putBytes(key: string, body: Buffer, contentType: string): Promise<void>;
  getRange(key: string, start: number, end: number): Promise<Buffer>;
  /** Unsigned URL, used only to confirm the bucket refuses anonymous reads. */
  publicUrl(key: string): string;
};

export type StorageSettings = { provider: string; endpoint?: string; region?: string; bucket: string; forcePathStyle?: boolean; accessKeyId: string; secretAccessKey: string };

const clients = new Map<string, ObjectStore>();

export function objectStoreConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return !!(env.S3_BUCKET && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY);
}

/** Non-secret description of a configuration, for admin and health pages. */
export function describeStorage(c: Pick<StorageSettings, 'provider' | 'endpoint' | 'bucket' | 'region'> | null) {
  if (!c) return { configured: false as const };
  let host: string | null = null;
  try { host = c.endpoint ? new URL(c.endpoint).hostname : 'aws'; } catch { host = 'invalid'; }
  return { configured: true as const, provider: c.provider, host, bucket: c.bucket, region: c.region || 'auto' };
}
export function objectStoreInfo(env: NodeJS.ProcessEnv = process.env) {
  return objectStoreConfigured(env) ? describeStorage({ provider: 's3', endpoint: env.S3_ENDPOINT, bucket: env.S3_BUCKET!, region: env.S3_REGION }) : { configured: false as const };
}

/** Identifies a configuration (secrets hashed) so a successful connection test applies only to the exact settings tested. */
export function storageFingerprint(c: StorageSettings) {
  return createHash('sha256').update(JSON.stringify([c.provider, c.endpoint ?? '', c.region ?? '', c.bucket, !!c.forcePathStyle, c.accessKeyId, c.secretAccessKey])).digest('hex').slice(0, 32);
}

/** R2 and B2 need an endpoint; validate the shape so a typo fails early with a clear code. */
export function validateStorageSettings(c: StorageSettings): string | null {
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(c.bucket)) return 'BUCKET_NAME';
  if (c.endpoint) {
    let u: URL; try { u = new URL(c.endpoint); } catch { return 'ENDPOINT'; }
    const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
    if (u.protocol !== 'https:' && !(local && process.env.NODE_ENV !== 'production')) return 'ENDPOINT_HTTPS';
    if (u.pathname !== '/' || u.search) return 'ENDPOINT';
    if (c.provider === 'r2' && !/\.r2\.cloudflarestorage\.com$/.test(u.hostname)) return 'ENDPOINT_PROVIDER';
    if (c.provider === 'b2' && !/^s3\.[a-z0-9-]+\.backblazeb2\.com$/.test(u.hostname)) return 'ENDPOINT_PROVIDER';
  } else if (c.provider !== 's3') return 'ENDPOINT';
  return null;
}

/** Legacy synchronous accessor: environment configuration only (kept for tests and tools). */
export function objectStore(): ObjectStore | null {
  if (!objectStoreConfigured()) return null;
  return makeObjectStore({ provider: 's3', endpoint: process.env.S3_ENDPOINT, region: process.env.S3_REGION, bucket: process.env.S3_BUCKET!, forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true', accessKeyId: process.env.S3_ACCESS_KEY_ID!, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY! });
}

export function makeObjectStore(c: StorageSettings): ObjectStore {
  const fp = storageFingerprint(c);
  const hit = clients.get(fp); if (hit) return hit;
  const bucket = c.bucket;
  const client = new S3Client({
    region: c.region || 'auto',
    endpoint: c.endpoint || undefined,
    forcePathStyle: !!c.forcePathStyle,
    credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
    maxAttempts: 3,
  });
  const notFound = (e: unknown) => { const n = (e as { name?: string; $metadata?: { httpStatusCode?: number } }); return n?.name === 'NotFound' || n?.name === 'NoSuchKey' || n?.$metadata?.httpStatusCode === 404; };
  const store: ObjectStore = {
    bucket,
    async createMultipart(key, contentType) {
      const r = await client.send(new CreateMultipartUploadCommand({ Bucket: bucket, Key: key, ContentType: contentType }));
      if (!r.UploadId) throw new Error('NO_UPLOAD_ID');
      return r.UploadId;
    },
    signPart: (key, uploadId, partNumber, expiresSec = 3600) =>
      getSignedUrl(client, new UploadPartCommand({ Bucket: bucket, Key: key, UploadId: uploadId, PartNumber: partNumber }), { expiresIn: expiresSec }),
    async listParts(key, uploadId) {
      const out: { partNumber: number; etag: string; size: number }[] = [];
      let marker: string | undefined;
      do {
        const r = await client.send(new ListPartsCommand({ Bucket: bucket, Key: key, UploadId: uploadId, PartNumberMarker: marker }));
        for (const p of r.Parts ?? []) out.push({ partNumber: p.PartNumber!, etag: p.ETag!, size: Number(p.Size ?? 0) });
        marker = r.IsTruncated ? String(r.NextPartNumberMarker) : undefined;
      } while (marker);
      return out;
    },
    async completeMultipart(key, uploadId, parts) {
      await client.send(new CompleteMultipartUploadCommand({ Bucket: bucket, Key: key, UploadId: uploadId, MultipartUpload: { Parts: [...parts].sort((a, b) => a.partNumber - b.partNumber).map((p) => ({ PartNumber: p.partNumber, ETag: p.etag })) } }));
    },
    async abortMultipart(key, uploadId) {
      try { await client.send(new AbortMultipartUploadCommand({ Bucket: bucket, Key: key, UploadId: uploadId })); } catch (e) { if (!notFound(e)) throw e; }
    },
    async head(key) {
      try {
        const r = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return { size: Number(r.ContentLength ?? 0), contentType: r.ContentType, metadata: r.Metadata ?? {} };
      } catch (e) { if (notFound(e)) return null; throw e; }
    },
    signGet: (key, opts = {}) => getSignedUrl(client, new GetObjectCommand({
      Bucket: bucket, Key: key,
      ResponseContentType: opts.contentType,
      ResponseContentDisposition: opts.downloadName ? `attachment; filename="${opts.downloadName.replace(/[^\w.-]/g, '_')}"` : undefined,
      ResponseCacheControl: 'private, no-store',
    }), { expiresIn: opts.expiresSec ?? 300 }),
    async putFile(key, file, contentType, metadata) {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: createReadStream(file), ContentLength: statSync(file).size, ContentType: contentType, Metadata: metadata }));
    },
    async putJson(key, value) {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: JSON.stringify(value), ContentType: 'application/json' }));
    },
    async getJson<T>(key: string) {
      try {
        const r = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        return JSON.parse(await r.Body!.transformToString()) as T;
      } catch (e) { if (notFound(e)) return null; throw e; }
    },
    async getStream(key) {
      const r = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      return r.Body as unknown as NodeJS.ReadableStream;
    },
    async list(prefix) {
      const out: { key: string; size: number; lastModified?: Date }[] = [];
      let token: string | undefined;
      do {
        const r = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }));
        for (const o of r.Contents ?? []) out.push({ key: o.Key!, size: Number(o.Size ?? 0), lastModified: o.LastModified });
        token = r.IsTruncated ? r.NextContinuationToken : undefined;
      } while (token);
      return out;
    },
    async remove(key) { await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })); },
    async listMultipart(prefix) {
      const out: { key: string; uploadId: string; initiated?: Date }[] = [];
      let km: string | undefined; let um: string | undefined;
      do {
        const r = await client.send(new ListMultipartUploadsCommand({ Bucket: bucket, Prefix: prefix, KeyMarker: km, UploadIdMarker: um }));
        for (const u of r.Uploads ?? []) out.push({ key: u.Key!, uploadId: u.UploadId!, initiated: u.Initiated });
        km = r.IsTruncated ? r.NextKeyMarker : undefined; um = r.IsTruncated ? r.NextUploadIdMarker : undefined;
      } while (km);
      return out;
    },
    async putBytes(key, body, contentType) { await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType })); },
    async getRange(key, start, end) {
      const r = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: `bytes=${start}-${end}` }));
      return Buffer.from(await r.Body!.transformToByteArray());
    },
    publicUrl(key) {
      const base = c.endpoint ? c.endpoint.replace(/\/$/, '') : `https://${bucket}.s3.${c.region || 'us-east-1'}.amazonaws.com`;
      return c.endpoint ? `${base}/${bucket}/${encodeURIComponent(key).replace(/%2F/g, '/')}` : `${base}/${key}`;
    },
  };
  clients.set(fp, store);
  return store;
}

/** Test hook. */
export function resetObjectStoreForTests() { clients.clear(); }

/** Multipart plan: S3 requires parts >= 5 MiB (except the last) and at most 10,000 parts. */
export function partPlan(size: number, preferred = 16 * 1024 * 1024) {
  const min = 5 * 1024 * 1024;
  let partSize = Math.max(min, preferred);
  while (Math.ceil(size / partSize) > 10_000) partSize *= 2;
  return { partSize, partCount: Math.max(1, Math.ceil(size / partSize)) };
}
