import { readFileSync, unlinkSync } from 'node:fs';
import type { Response } from 'express';
import type { PrismaService } from './core';
import { safeName, sendPrivate, sendPrivateInline } from './files';

type Db = Pick<PrismaService, 'storedFile'>;

/**
 * Durable file store. Render's local disk is wiped on every deploy, so uploaded bytes are kept in PostgreSQL,
 * keyed by the same storage key the owning row already holds. Files uploaded before this existed are still
 * served from disk while they remain there.
 */
export async function persistFile(db: Db, key: string, file: { path: string; mimetype: string }) {
  const data = readFileSync(file.path);
  await db.storedFile.upsert({ where: { key }, create: { key, data, mimeType: file.mimetype, size: data.byteLength }, update: { data, mimeType: file.mimetype, size: data.byteLength } });
  try { unlinkSync(file.path); } catch { /* temp file already gone */ }
}

export async function removeStoredFile(db: Db, key: string | null | undefined) {
  if (key) await db.storedFile.deleteMany({ where: { key } });
}

/** Send a stored file (database first, then legacy disk). Callers authorize before calling. */
export async function sendStored(db: Db, res: Response, key: string, name: string, mime: string, opts: { inline?: boolean; cache?: string } = {}) {
  const row = await db.storedFile.findUnique({ where: { key } });
  if (row) {
    res.set({
      'Content-Type': mime || row.mimeType,
      'Content-Length': String(row.data.byteLength),
      'Content-Disposition': `${opts.inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(safeName(name))}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': opts.cache ?? 'private, no-store',
    });
    res.send(Buffer.from(row.data));
    return;
  }
  (opts.inline ? sendPrivateInline : sendPrivate)(res, key, name, mime);
}
