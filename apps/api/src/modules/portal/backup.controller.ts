import { Controller, Delete, Get, HttpCode, Param, Post, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { spawn, spawnSync } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Response } from 'express';
import { Auth, AuthContext, Errors, PrismaService, RequirePermissions, audit, encKey } from '../../common/core';
import { STORAGE_ROOT, sendPrivate } from '../../common/files';
import { resolveStorage, storageStatus } from '../../common/storage';

/** File layout: MAGIC | 12-byte IV | AES-256-GCM ciphertext of a pg_dump custom-format archive | 16-byte tag. */
export const BACKUP_MAGIC = Buffer.from('SKHBAK1');
const DIR = path.join(STORAGE_ROOT, 'backups');
const ID = /^\d{8}T\d{6}Z-[a-f0-9]{8}$/;
type Meta = {
  id: string; createdAt: string; by: string; status: 'RUNNING' | 'DONE' | 'FAILED'; size?: number; sha256?: string; error?: string; finishedAt?: string;
  /** Durable copy in object storage, confirmed by size + checksum after upload. */
  remote?: { key: string; verifiedAt: string } | null; remoteError?: string;
  /** Last integrity check: decrypts the whole archive and checks the GCM tag + pg_dump header. */
  verify?: { ok: boolean; at: string; error?: string };
};

/** Remote backups kept (oldest deleted first). Local copies on the server disk are temporary. */
const RETAIN = () => Math.max(1, Number(process.env.BACKUP_RETENTION_COUNT ?? 14) || 14);
const LOCAL_KEEP = 3;

/** A key used only for backups, derived from APP_ENCRYPTION_KEY. */
const backupKey = () => Buffer.from(hkdfSync('sha256', encKey(), Buffer.alloc(0), Buffer.from('skh-backup-v1'), 32));
const pgDump = () => process.env.PG_DUMP_PATH || 'pg_dump';
function tool() {
  try {
    const r = spawnSync(pgDump(), ['--version'], { encoding: 'utf8', timeout: 5000, windowsHide: true });
    return r.status === 0 ? { available: true, version: r.stdout.trim() } : { available: false, version: null };
  } catch { return { available: false, version: null }; }
}
const metaPath = (id: string) => path.join(DIR, `${id}.json`);
const filePath = (id: string) => path.join(DIR, `${id}.skhbak`);
const readMeta = (id: string): Meta | null => { try { return JSON.parse(readFileSync(metaPath(id), 'utf8')); } catch { return null; } };
const writeMeta = (m: Meta) => writeFileSync(metaPath(m.id), JSON.stringify(m));
const remoteKey = (id: string, ext: 'skhbak' | 'json') => `backups/${id}.${ext}`;

/**
 * Decrypts a backup stream end to end without writing the plaintext anywhere. Succeeds only when the GCM tag
 * authenticates (right key, unmodified file) and the content is a pg_dump archive.
 */
export async function verifyBackupStream(input: NodeJS.ReadableStream, size: number, key: Buffer): Promise<{ ok: boolean; error?: string }> {
  if (size < BACKUP_MAGIC.length + 12 + 16 + 5) return { ok: false, error: 'TOO_SMALL' };
  const bodyEnd = size - 16;
  let pos = 0; let header = Buffer.alloc(0); let tag = Buffer.alloc(0); let decipher: import('node:crypto').DecipherGCM | null = null;
  let firstPlain = Buffer.alloc(0);
  for await (const raw of input as AsyncIterable<Buffer>) {
    let chunk = Buffer.from(raw);
    // Header: MAGIC + IV
    if (header.length < BACKUP_MAGIC.length + 12) {
      const need = BACKUP_MAGIC.length + 12 - header.length;
      header = Buffer.concat([header, chunk.subarray(0, need)]); chunk = chunk.subarray(need); pos += Math.min(need, raw.length);
      if (header.length < BACKUP_MAGIC.length + 12) continue;
      if (!header.subarray(0, BACKUP_MAGIC.length).equals(BACKUP_MAGIC)) return { ok: false, error: 'NOT_A_BACKUP' };
      decipher = createDecipheriv('aes-256-gcm', key, header.subarray(BACKUP_MAGIC.length)) as import('node:crypto').DecipherGCM;
    }
    if (!chunk.length) continue;
    const bodyPart = chunk.subarray(0, Math.max(0, bodyEnd - pos));
    const tagPart = chunk.subarray(bodyPart.length);
    if (bodyPart.length) { const out = decipher!.update(bodyPart); if (firstPlain.length < 5) firstPlain = Buffer.concat([firstPlain, out.subarray(0, 5)]); }
    if (tagPart.length) tag = Buffer.concat([tag, tagPart]);
    pos += chunk.length;
  }
  if (!decipher || tag.length !== 16) return { ok: false, error: 'TRUNCATED' };
  try { decipher.setAuthTag(tag); decipher.final(); } catch { return { ok: false, error: 'AUTH_FAILED' }; }
  if (firstPlain.subarray(0, 5).toString('latin1') !== 'PGDMP') return { ok: false, error: 'NOT_PG_DUMP' };
  return { ok: true };
}

/**
 * Encrypted database backups (super admin only). The archive is produced by the real pg_dump; if the tool is
 * not installed the request is refused rather than producing something that only looks like a backup.
 * With S3-compatible storage configured, every backup is copied there and confirmed (size + SHA-256), and the
 * newest BACKUP_RETENTION_COUNT are kept; the server-disk copy is temporary (Render disks are wiped on deploy).
 * Restoring is deliberately NOT offered in the web UI: download, then scripts/backup/restore.mjs into an
 * empty database chosen by the operator.
 */
@ApiTags('admin')
@Controller('admin/backups')
export class BackupController {
  constructor(private db: PrismaService) { mkdirSync(DIR, { recursive: true }); }

  private localMetas(): Meta[] {
    return readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => readMeta(f.slice(0, -5))).filter(Boolean) as Meta[];
  }

  private async remoteMetas(): Promise<Meta[]> {
    const store = (await resolveStorage(this.db)).store; if (!store) return [];
    const keys = (await store.list('backups/')).filter((o) => o.key.endsWith('.json'));
    const metas = await Promise.all(keys.map((o) => store.getJson<Meta>(o.key).catch(() => null)));
    return metas.filter((m): m is Meta => !!m && ID.test(m.id));
  }

  @Get() @RequirePermissions('backups.manage')
  async list() {
    const local = this.localMetas();
    // A RUNNING entry whose process died with the server is reported as failed.
    for (const m of local) if (m.status === 'RUNNING' && Date.now() - new Date(m.createdAt).getTime() > 6 * 3600_000) { m.status = 'FAILED'; m.error = 'INTERRUPTED'; writeMeta(m); }
    let remote: Meta[] = []; let storageError: string | null = null;
    try { remote = await this.remoteMetas(); } catch (e) { storageError = (e as Error).name || 'STORAGE_ERROR'; }
    const byId = new Map<string, Meta & { local: boolean }>();
    for (const m of remote) byId.set(m.id, { ...m, local: false });
    for (const m of local) byId.set(m.id, { ...(byId.get(m.id) ?? {}), ...m, remote: m.remote ?? byId.get(m.id)?.remote ?? null, local: existsSync(filePath(m.id)) });
    const items = [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { data: { tool: tool(), encrypted: true, storage: storageStatus(await resolveStorage(this.db)), storageError, retention: RETAIN(), items } };
  }

  @Post() @HttpCode(202) @RequirePermissions('backups.manage')
  async create(@Auth() a: AuthContext) {
    const t = tool();
    if (!t.available) throw Errors.badRequest('BACKUP_TOOL_MISSING');
    if (this.localMetas().find((m) => m.status === 'RUNNING')) throw Errors.conflict('BACKUP_RUNNING');
    const id = `${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')}-${randomBytes(4).toString('hex')}`;
    const me = await this.db.user.findUnique({ where: { id: a.userId }, select: { displayName: true } });
    const meta: Meta = { id, createdAt: new Date().toISOString(), by: me?.displayName ?? a.userId, status: 'RUNNING' };
    writeMeta(meta);
    await audit(this.db, a, 'backup.started', 'Backup', id);

    const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', backupKey(), iv);
    const hash = createHash('sha256');
    const tmp = path.join(DIR, `${id}.part`); const out = createWriteStream(tmp);
    const write = (b: Buffer) => { hash.update(b); out.write(b); };
    write(BACKUP_MAGIC); write(iv);
    // The connection string goes through the environment, never the command line (visible in process lists).
    const url = new URL(process.env.DATABASE_URL!); const schema = url.searchParams.get('schema'); url.search = '';
    const child = spawn(pgDump(), ['--format=custom', '--no-owner', '--no-privileges', ...(schema ? [`--schema=${schema}`] : [])], {
      env: { ...process.env, PGHOST: url.hostname, PGPORT: url.port || '5432', PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: url.pathname.slice(1) },
      windowsHide: true,
    });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-2000); });
    child.stdout.pipe(cipher);
    cipher.on('data', (d: Buffer) => write(d));
    let failed = false;
    // Called from several events and never throws: an error here would stop the whole API.
    const fail = (err: string) => { if (failed) return; failed = true; try { out.destroy(); unlinkSync(tmp); } catch { /* gone */ } try { writeMeta({ ...meta, status: 'FAILED', error: err.slice(0, 300), finishedAt: new Date().toISOString() }); } catch { /* disk full */ } audit(this.db, a, 'backup.failed', 'Backup', id).catch(() => undefined); };
    out.on('error', (e) => { child.kill(); fail(e.message); });
    child.on('error', (e) => fail(String(e.message)));
    // Wait for BOTH the process exit and the cipher flush, in whichever order they happen.
    const exited = new Promise<number | null>((r) => child.on('close', r));
    const flushed = new Promise<void>((r) => cipher.on('end', r));
    void Promise.all([exited, flushed]).then(([code]) => {
      if (code !== 0) return fail(stderr.replace(/password\S*/gi, '[REDACTED]') || `exit ${code}`);
      if (failed) return;
      const tag = cipher.getAuthTag(); hash.update(tag);
      out.end(tag, () => {
        try {
        renameSync(tmp, filePath(id));
        const done: Meta = { ...meta, status: 'DONE', size: statSync(filePath(id)).size, sha256: hash.digest('hex'), finishedAt: new Date().toISOString() };
        writeMeta(done);
        audit(this.db, a, 'backup.completed', 'Backup', id).catch(() => undefined);
        this.ship(done, a).catch((e) => console.error(`backup copy failed: ${(e as Error).message}`));
        } catch (e) { fail((e as Error).message); }
      });
    }).catch((e) => fail((e as Error).message));
    return { data: meta };
  }

  /** Copies a finished backup to object storage, confirms it, then applies retention. */
  private async ship(m: Meta, a: AuthContext) {
    const rs = await resolveStorage(this.db); const store = rs.verified ? rs.store : null;
    if (!store) return;
    try {
      const key = remoteKey(m.id, 'skhbak');
      await store.putFile(key, filePath(m.id), 'application/octet-stream', { sha256: m.sha256!, 'backup-id': m.id });
      const head = await store.head(key);
      if (!head || head.size !== m.size || head.metadata.sha256 !== m.sha256) throw new Error('REMOTE_VERIFY_FAILED');
      const shipped: Meta = { ...m, remote: { key, verifiedAt: new Date().toISOString() }, remoteError: undefined };
      await store.putJson(remoteKey(m.id, 'json'), shipped);
      writeMeta(shipped);
      await audit(this.db, a, 'backup.stored_remote', 'Backup', m.id, { size: m.size });
      await this.applyRetention();
    } catch (e) {
      writeMeta({ ...m, remote: null, remoteError: String((e as Error).message || (e as Error).name).slice(0, 200) });
      await audit(this.db, a, 'backup.remote_failed', 'Backup', m.id);
    }
  }

  private async applyRetention() {
    const store = (await resolveStorage(this.db)).store;
    if (store) {
      const done = (await this.remoteMetas()).filter((m) => m.status === 'DONE').sort((x, y) => y.createdAt.localeCompare(x.createdAt));
      for (const old of done.slice(RETAIN())) {
        // The description goes last: while it exists the next run tries the archive again.
        try { await store.remove(remoteKey(old.id, 'skhbak')); await store.remove(remoteKey(old.id, 'json')); } catch { /* next run */ }
      }
    }
    // Server disk is temporary: keep only the newest few local archives that are safely stored remotely.
    const local = this.localMetas().filter((m) => m.status === 'DONE' && m.remote).sort((x, y) => y.createdAt.localeCompare(x.createdAt));
    for (const old of local.slice(LOCAL_KEEP)) try { unlinkSync(filePath(old.id)); } catch { /* gone */ }
  }

  /** Integrity check of a stored backup (local file, else the remote copy). Nothing is decrypted to disk. */
  @Post(':id/verify') @RequirePermissions('backups.manage')
  async verify(@Auth() a: AuthContext, @Param('id') id: string) {
    if (!ID.test(id)) throw Errors.notFound();
    const local = readMeta(id); const store = (await resolveStorage(this.db)).store;
    let result: { ok: boolean; error?: string };
    if (existsSync(filePath(id))) result = await verifyBackupStream(createReadStream(filePath(id)), statSync(filePath(id)).size, backupKey());
    else if (store && (await store.head(remoteKey(id, 'skhbak')))) {
      const head = (await store.head(remoteKey(id, 'skhbak')))!;
      result = await verifyBackupStream(await store.getStream(remoteKey(id, 'skhbak')), head.size, backupKey());
    } else throw Errors.notFound();
    const at = new Date().toISOString();
    if (local) writeMeta({ ...local, verify: { ok: result.ok, at, error: result.error } });
    if (store) { const rm = await store.getJson<Meta>(remoteKey(id, 'json')).catch(() => null); if (rm) await store.putJson(remoteKey(id, 'json'), { ...rm, verify: { ok: result.ok, at, error: result.error } }).catch(() => undefined); }
    await audit(this.db, a, result.ok ? 'backup.verified' : 'backup.verify_failed', 'Backup', id, result.error ? { error: result.error } : undefined);
    return { data: { ok: result.ok, error: result.error ?? null, at } };
  }

  /** Downloads stay encrypted; only someone holding APP_ENCRYPTION_KEY can restore them. */
  @Get(':id/download') @RequirePermissions('backups.manage')
  async download(@Auth() a: AuthContext, @Param('id') id: string, @Res() res: Response) {
    if (!ID.test(id)) throw Errors.notFound();
    if (readMeta(id)?.status === 'DONE' && existsSync(filePath(id))) {
      await audit(this.db, a, 'backup.downloaded', 'Backup', id);
      sendPrivate(res, `backups/${id}.skhbak`, `sipsara-${id}.skhbak`);
      return;
    }
    const store = (await resolveStorage(this.db)).store;
    if (!store || !(await store.head(remoteKey(id, 'skhbak')))) throw Errors.notFound();
    await audit(this.db, a, 'backup.downloaded', 'Backup', id, { from: 'remote' });
    res.set('Cache-Control', 'private, no-store').redirect(302, await store.signGet(remoteKey(id, 'skhbak'), { expiresSec: 300, downloadName: `sipsara-${id}.skhbak`, contentType: 'application/octet-stream' }));
  }

  @Delete(':id') @HttpCode(204) @RequirePermissions('backups.manage')
  async remove(@Auth() a: AuthContext, @Param('id') id: string) {
    if (!ID.test(id)) throw Errors.notFound();
    const m = readMeta(id); const store = (await resolveStorage(this.db)).store;
    const remoteExists = !!store && !!(await store.head(remoteKey(id, 'json')));
    if (!m && !remoteExists) throw Errors.notFound();
    if (m?.status === 'RUNNING') throw Errors.conflict('BACKUP_RUNNING');
    if (remoteExists) {
      try { await store!.remove(remoteKey(id, 'skhbak')); await store!.remove(remoteKey(id, 'json')); }
      catch { await audit(this.db, a, 'backup.delete_failed', 'Backup', id); throw Errors.conflict('REMOTE_DELETE_FAILED'); }
    }
    for (const ext of ['.skhbak', '.json', '.part']) try { unlinkSync(path.join(DIR, id + ext)); } catch { /* gone */ }
    await audit(this.db, a, 'backup.deleted', 'Backup', id);
  }
}
