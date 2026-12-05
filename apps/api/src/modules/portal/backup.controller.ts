import { Controller, Delete, Get, HttpCode, Param, Post, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { spawn, spawnSync } from 'node:child_process';
import { createCipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Response } from 'express';
import { Auth, AuthContext, Errors, PrismaService, RequirePermissions, audit, encKey } from '../../common/core';
import { STORAGE_ROOT, sendPrivate } from '../../common/files';

/** File layout: MAGIC | 12-byte IV | AES-256-GCM ciphertext of a pg_dump custom-format archive | 16-byte tag. */
export const BACKUP_MAGIC = Buffer.from('SKHBAK1');
const DIR = path.join(STORAGE_ROOT, 'backups');
const ID = /^\d{8}T\d{6}Z-[a-f0-9]{8}$/;
type Meta = { id: string; createdAt: string; by: string; status: 'RUNNING' | 'DONE' | 'FAILED'; size?: number; error?: string; finishedAt?: string };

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
const readMeta = (id: string): Meta | null => { try { return JSON.parse(readFileSync(metaPath(id), 'utf8')); } catch { return null; } };
const writeMeta = (m: Meta) => writeFileSync(metaPath(m.id), JSON.stringify(m));

/**
 * Encrypted database backups (super admin only). The archive is produced by the real pg_dump; if the tool is
 * not installed the request is refused rather than producing something that only looks like a backup.
 * Restoring is deliberately NOT offered in the web UI: see scripts/backup/restore.mjs and docs.
 */
@ApiTags('admin')
@Controller('admin/backups')
export class BackupController {
  constructor(private db: PrismaService) { mkdirSync(DIR, { recursive: true }); }

  @Get() @RequirePermissions('backups.manage')
  list() {
    const items = readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => readMeta(f.slice(0, -5))).filter(Boolean) as Meta[];
    // A RUNNING entry whose process died with the server is reported as failed.
    for (const m of items) if (m.status === 'RUNNING' && Date.now() - new Date(m.createdAt).getTime() > 6 * 3600_000) { m.status = 'FAILED'; m.error = 'INTERRUPTED'; writeMeta(m); }
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { data: { tool: tool(), encrypted: true, items } };
  }

  @Post() @HttpCode(202) @RequirePermissions('backups.manage')
  async create(@Auth() a: AuthContext) {
    const t = tool();
    if (!t.available) throw Errors.badRequest('BACKUP_TOOL_MISSING');
    const running = readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => readMeta(f.slice(0, -5))).find((m) => m?.status === 'RUNNING');
    if (running) throw Errors.conflict('BACKUP_RUNNING');
    const id = `${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')}-${randomBytes(4).toString('hex')}`;
    const me = await this.db.user.findUnique({ where: { id: a.userId }, select: { displayName: true } });
    const meta: Meta = { id, createdAt: new Date().toISOString(), by: me?.displayName ?? a.userId, status: 'RUNNING' };
    writeMeta(meta);
    await audit(this.db, a, 'backup.started', 'Backup', id);

    const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', backupKey(), iv);
    const tmp = path.join(DIR, `${id}.part`); const out = createWriteStream(tmp);
    out.write(BACKUP_MAGIC); out.write(iv);
    // The connection string goes through the environment, never the command line (visible in process lists).
    const url = new URL(process.env.DATABASE_URL!); const schema = url.searchParams.get('schema'); url.search = '';
    const child = spawn(pgDump(), ['--format=custom', '--no-owner', '--no-privileges', ...(schema ? [`--schema=${schema}`] : [])], {
      env: { ...process.env, PGHOST: url.hostname, PGPORT: url.port || '5432', PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: url.pathname.slice(1) },
      windowsHide: true,
    });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-2000); });
    child.stdout.pipe(cipher).pipe(out, { end: false });
    const fail = (err: string) => { try { out.destroy(); unlinkSync(tmp); } catch { /* gone */ } writeMeta({ ...meta, status: 'FAILED', error: err.slice(0, 300), finishedAt: new Date().toISOString() }); void audit(this.db, a, 'backup.failed', 'Backup', id); };
    child.on('error', (e) => fail(String(e.message)));
    // Wait for BOTH the process exit and the cipher flush, in whichever order they happen.
    const exited = new Promise<number | null>((r) => child.on('close', r));
    const flushed = new Promise<void>((r) => cipher.on('end', r));
    void Promise.all([exited, flushed]).then(([code]) => {
      if (code !== 0) return fail(stderr.replace(/password\S*/gi, '[REDACTED]') || `exit ${code}`);
      out.end(cipher.getAuthTag(), () => {
        renameSync(tmp, path.join(DIR, `${id}.skhbak`));
        writeMeta({ ...meta, status: 'DONE', size: statSync(path.join(DIR, `${id}.skhbak`)).size, finishedAt: new Date().toISOString() });
        void audit(this.db, a, 'backup.completed', 'Backup', id);
      });
    });
    return { data: meta };
  }

  /** Downloads stay encrypted; only someone holding APP_ENCRYPTION_KEY can restore them. */
  @Get(':id/download') @RequirePermissions('backups.manage')
  async download(@Auth() a: AuthContext, @Param('id') id: string, @Res() res: Response) {
    if (!ID.test(id) || readMeta(id)?.status !== 'DONE' || !existsSync(path.join(DIR, `${id}.skhbak`))) throw Errors.notFound();
    await audit(this.db, a, 'backup.downloaded', 'Backup', id);
    sendPrivate(res, `backups/${id}.skhbak`, `sipsara-${id}.skhbak`);
  }

  @Delete(':id') @HttpCode(204) @RequirePermissions('backups.manage')
  async remove(@Auth() a: AuthContext, @Param('id') id: string) {
    const m = ID.test(id) ? readMeta(id) : null;
    if (!m) throw Errors.notFound();
    if (m.status === 'RUNNING') throw Errors.conflict('BACKUP_RUNNING');
    for (const ext of ['.skhbak', '.json', '.part']) try { unlinkSync(path.join(DIR, id + ext)); } catch { /* gone */ }
    await audit(this.db, a, 'backup.deleted', 'Backup', id);
  }
}
