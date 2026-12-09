import { randomBytes } from 'node:crypto';
import type { PrismaClient } from '@skh/database';
import { getIntegration } from './integrations';
import { ObjectStore, StorageSettings, describeStorage, makeObjectStore, storageFingerprint, validateStorageSettings } from './objectStore';

/**
 * Durable object storage resolved from Admin → Integrations → Object storage (secrets AES-GCM encrypted in the
 * database) or, failing that, S3_* environment variables. Uploads and backup copies are allowed only when the
 * exact current settings have passed the connection test ("verified"), so a typo can never send course videos
 * to the wrong place or leave them unreadable.
 */
export type ResolvedStorage = {
  settings: StorageSettings | null;
  source: 'database' | 'environment' | 'none';
  store: ObjectStore | null;
  verified: boolean;
  fingerprint: string | null;
  lastTest: StorageTest | null;
};
export type StorageStep = { step: string; ok: boolean; detail?: string };
export type StorageTest = { ok: boolean; code: string; at: string; fingerprint: string | null; steps: StorageStep[]; detail?: string; source?: string; sandbox?: boolean };

let cache: { at: number; v: ResolvedStorage } | null = null;
export const invalidateStorage = () => { cache = null; };

export async function resolveStorage(db: PrismaClient): Promise<ResolvedStorage> {
  if (cache && Date.now() - cache.at < 15_000) return cache.v;
  const i = await getIntegration<Record<string, string>, Record<string, string>>(db, 'STORAGE');
  const testRow = await db.systemSetting.findUnique({ where: { key: 'integration.test.STORAGE' } });
  const lastTest = (testRow?.value ?? null) as StorageTest | null;
  let v: ResolvedStorage = { settings: null, source: 'none', store: null, verified: false, fingerprint: null, lastTest };
  if (i.configured) {
    const settings: StorageSettings = {
      provider: i.provider === 'none' ? 's3' : i.provider,
      endpoint: i.config.endpoint || undefined, region: i.config.region || undefined, bucket: i.config.bucket,
      forcePathStyle: i.config.forcePathStyle === 'true', accessKeyId: i.secrets.accessKeyId, secretAccessKey: i.secrets.secretAccessKey,
    };
    if (!validateStorageSettings(settings)) {
      const fingerprint = storageFingerprint(settings);
      v = { settings, source: i.source, store: makeObjectStore(settings), fingerprint, lastTest, verified: !!lastTest?.ok && lastTest.fingerprint === fingerprint };
    }
  }
  cache = { at: Date.now(), v };
  return v;
}

export function storageStatus(r: ResolvedStorage) {
  return { ...describeStorage(r.settings), source: r.source, verified: r.verified, lastTest: r.lastTest ? { ok: r.lastTest.ok, code: r.lastTest.code, at: r.lastTest.at, current: r.lastTest.fingerprint === r.fingerprint } : null };
}

/**
 * End-to-end check of the exact paths the application uses: write, read, ranged read, presigned ranged read
 * (video playback), multipart upload through a presigned part URL (teacher uploads), browser CORS preflight,
 * anonymous access refused (private bucket), delete. Leaves nothing behind.
 */
export async function runStorageTest(store: ObjectStore, webOrigin: string | undefined): Promise<{ ok: boolean; code: string; steps: StorageStep[] }> {
  const steps: StorageStep[] = [];
  const id = randomBytes(8).toString('hex');
  const key = `_healthcheck/${id}.bin`; const mpKey = `_healthcheck/${id}-mp.bin`;
  const body = randomBytes(4096);
  let code = 'CONNECTED';
  const step = async (name: string, fn: () => Promise<string | void>, failCode: string) => {
    if (code !== 'CONNECTED' && failCode !== 'CLEANUP') { steps.push({ step: name, ok: false, detail: 'skipped' }); return; }
    try { const d = await fn(); steps.push({ step: name, ok: true, ...(d ? { detail: d } : {}) }); }
    catch (e) { steps.push({ step: name, ok: false, detail: String((e as Error).name === 'Error' ? (e as Error).message : (e as Error).name).slice(0, 120) }); if (code === 'CONNECTED') code = failCode; }
  };
  await step('write', () => store.putBytes(key, body, 'application/octet-stream'), 'WRITE_FAILED');
  await step('read', async () => { const h = await store.head(key); if (h?.size !== body.length) throw new Error('SIZE_MISMATCH'); }, 'READ_FAILED');
  await step('range', async () => { const b = await store.getRange(key, 100, 199); if (!b.equals(body.subarray(100, 200))) throw new Error('RANGE_MISMATCH'); }, 'RANGE_FAILED');
  await step('signedRange', async () => {
    const r = await fetch(await store.signGet(key, { expiresSec: 60 }), { headers: { range: 'bytes=10-19' }, signal: AbortSignal.timeout(15_000) });
    const b = Buffer.from(await r.arrayBuffer());
    if (r.status !== 206 || !b.equals(body.subarray(10, 20))) throw new Error(`HTTP_${r.status}`);
  }, 'SIGNED_URL_FAILED');
  // The provider must reject altered and expired presigned links; otherwise a leaked link would be permanent.
  await step('signature', async () => {
    const u = new URL(await store.signGet(key, { expiresSec: 60 }));
    const sig = u.searchParams.get('X-Amz-Signature') ?? '';
    u.searchParams.set('X-Amz-Signature', (sig[0] === '0' ? '1' : '0') + sig.slice(1));
    const r = await fetch(u, { signal: AbortSignal.timeout(15_000) });
    if (r.ok) throw new Error('TAMPERED_URL_ACCEPTED');
    return `HTTP ${r.status}`;
  }, 'SIGNATURE_NOT_ENFORCED');
  await step('expiry', async () => {
    const u = await store.signGet(key, { expiresSec: 1 });
    await new Promise((res) => setTimeout(res, 2500));
    const r = await fetch(u, { signal: AbortSignal.timeout(15_000) });
    if (r.ok) throw new Error('EXPIRED_URL_ACCEPTED');
    return `HTTP ${r.status}`;
  }, 'EXPIRY_NOT_ENFORCED');
  await step('private', async () => {
    const r = await fetch(store.publicUrl(key), { signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (r && r.ok) throw new Error('PUBLIC_READ_ALLOWED');
    return r ? `HTTP ${r.status}` : 'unreachable';
  }, 'BUCKET_PUBLIC');
  await step('multipart', async () => {
    const uploadId = await store.createMultipart(mpKey, 'application/octet-stream');
    try {
      const url = await store.signPart(mpKey, uploadId, 1, 300);
      const r = await fetch(url, { method: 'PUT', body: body.subarray(0, 1024), signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(`PART_HTTP_${r.status}`);
      const parts = await store.listParts(mpKey, uploadId);
      if (parts.length !== 1) throw new Error('PART_LIST');
      await store.completeMultipart(mpKey, uploadId, parts);
      if ((await store.head(mpKey))?.size !== 1024) throw new Error('MULTIPART_SIZE');
    } catch (e) { await store.abortMultipart(mpKey, uploadId).catch(() => undefined); throw e; }
  }, 'MULTIPART_FAILED');
  if (webOrigin) await step('cors', async () => {
    const uploadId = await store.createMultipart(mpKey + '.cors', 'application/octet-stream');
    try {
      const url = await store.signPart(mpKey + '.cors', uploadId, 1, 300);
      const r = await fetch(url, { method: 'OPTIONS', headers: { origin: webOrigin, 'access-control-request-method': 'PUT', 'access-control-request-headers': 'content-type' }, signal: AbortSignal.timeout(15_000) });
      const allow = r.headers.get('access-control-allow-origin');
      if (!(allow === '*' || allow === webOrigin)) throw new Error(`CORS_NOT_ALLOWED (${r.status})`);
    } finally { await store.abortMultipart(mpKey + '.cors', uploadId).catch(() => undefined); }
  }, 'CORS_MISSING');
  await step('delete', async () => { await store.remove(key).catch(() => undefined); await store.remove(mpKey).catch(() => undefined); if (await store.head(key)) throw new Error('STILL_PRESENT'); }, 'CLEANUP');
  return { ok: code === 'CONNECTED' && steps.every((s) => s.ok), code: code === 'CONNECTED' && !steps.every((s) => s.ok) ? 'CLEANUP_FAILED' : code, steps };
}

/** Bytes used per prefix (cached), for the usage panel. */
let usageCache: { at: number; fp: string; v: { videos: { count: number; bytes: number }; backups: { count: number; bytes: number }; other: { count: number; bytes: number }; at: string } } | null = null;
export async function storageUsage(r: ResolvedStorage, fresh = false) {
  if (!r.store || !r.fingerprint) return null;
  if (!fresh && usageCache && usageCache.fp === r.fingerprint && Date.now() - usageCache.at < 10 * 60_000) return usageCache.v;
  const all = await r.store.list('');
  const bucketOf = (k: string) => (k.startsWith('videos/') ? 'videos' : k.startsWith('backups/') ? 'backups' : 'other');
  const v = { videos: { count: 0, bytes: 0 }, backups: { count: 0, bytes: 0 }, other: { count: 0, bytes: 0 }, at: new Date().toISOString() };
  for (const o of all) { const b = v[bucketOf(o.key)]; b.count++; b.bytes += o.size; }
  usageCache = { at: Date.now(), fp: r.fingerprint, v };
  return v;
}

/**
 * Removes only what is provably unused: multipart uploads and UPLOADING rows older than 48 h, objects under
 * videos/ older than 24 h that no VideoAsset row references, and leftover health-check objects. Database rows
 * of READY videos are never touched, and nothing outside videos/ and _healthcheck/ is deleted.
 */
export async function sweepStorage(db: PrismaClient, r: ResolvedStorage, now = Date.now()) {
  const out = { staleUploads: 0, multipartAborted: 0, orphanObjects: 0, healthcheck: 0 };
  if (!r.store) return out;
  const store = r.store;
  const stale = await db.videoAsset.findMany({ where: { status: 'UPLOADING', createdAt: { lt: new Date(now - 48 * 3600_000) } }, take: 200 });
  for (const v of stale) {
    if (v.storage === 's3' && v.uploadId) await store.abortMultipart(v.storageKey, v.uploadId).catch(() => undefined);
    await db.videoAsset.delete({ where: { id: v.id } }).catch(() => undefined);
    out.staleUploads++;
  }
  const live = new Set((await db.videoAsset.findMany({ where: { storage: 's3', status: 'UPLOADING' }, select: { uploadId: true } })).map((x) => x.uploadId));
  for (const u of await store.listMultipart('videos/')) {
    if (!live.has(u.uploadId) && u.initiated && now - u.initiated.getTime() > 48 * 3600_000) { await store.abortMultipart(u.key, u.uploadId).catch(() => undefined); out.multipartAborted++; }
  }
  const objects = await store.list('videos/');
  if (objects.length) {
    const known = new Set((await db.videoAsset.findMany({ where: { storageKey: { in: objects.map((o) => o.key) } }, select: { storageKey: true } })).map((x) => x.storageKey));
    for (const o of objects) {
      if (!known.has(o.key) && o.lastModified && now - o.lastModified.getTime() > 24 * 3600_000) { await store.remove(o.key).catch(() => undefined); out.orphanObjects++; }
    }
  }
  for (const o of await store.list('_healthcheck/')) if (o.lastModified && now - o.lastModified.getTime() > 3600_000) { await store.remove(o.key).catch(() => undefined); out.healthcheck++; }
  return out;
}
