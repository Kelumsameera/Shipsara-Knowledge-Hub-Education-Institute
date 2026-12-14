import { mkdirSync, readFileSync, unlinkSync, createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import type { Response } from 'express';
import { diskStorage } from 'multer';
import { randomToken, Errors } from './core';

export const STORAGE_ROOT = path.resolve(process.env.STORAGE_DIR ?? path.join(__dirname, '../../../../storage'));
export type Upload = { path: string; mimetype: string; size: number; originalname: string };

/** Allowed document/image types, checked by declared MIME *and* file signature (magic bytes). */
const SIGNATURES: Record<string, (b: Buffer) => boolean> = {
  'application/pdf': (b) => b.subarray(0, 4).toString('latin1') === '%PDF',
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/webp': (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': (b) => b[0] === 0x50 && b[1] === 0x4b,
};
export const DOC_TYPES = Object.keys(SIGNATURES);

export function privateUpload(sub: string, maxBytes: number, types = DOC_TYPES) {
  const dir = path.join(STORAGE_ROOT, sub);
  mkdirSync(dir, { recursive: true });
  return {
    storage: diskStorage({ destination: dir, filename: (_r: unknown, _f: unknown, cb: (e: Error | null, n: string) => void) => cb(null, randomToken(18)) }),
    limits: { fileSize: maxBytes, files: 1 },
    fileFilter: (_r: unknown, f: { mimetype: string }, cb: (e: Error | null, ok: boolean) => void) => cb(null, types.includes(f.mimetype)),
  };
}

/** Verify signature after upload; delete and refuse on mismatch. Returns the storage key relative to STORAGE_ROOT. */
export function acceptUpload(file: Upload | undefined, sub: string) {
  if (!file) throw Errors.badRequest('FILE_REQUIRED_OR_TYPE_NOT_ALLOWED');
  const head = readFileSync(file.path).subarray(0, 16);
  if (!SIGNATURES[file.mimetype]?.(head)) { discard(file); throw Errors.badRequest('FILE_CONTENT_MISMATCH'); }
  return `${sub}/${path.basename(file.path)}`;
}
const OFFICE_97 = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]); // .doc, .xls, .ppt
/** True when the first bytes are what the declared type says. Office 2007+ files and archives are all ZIP containers. */
export function contentMatches(file: Upload) {
  const head = readFileSync(file.path).subarray(0, 16);
  const known = SIGNATURES[file.mimetype];
  if (known) return known(head);
  if (/zip|openxmlformats/.test(file.mimetype)) return head[0] === 0x50 && head[1] === 0x4b;
  return /msword|ms-excel|ms-powerpoint/.test(file.mimetype) && head.subarray(0, 8).equals(OFFICE_97);
}
export function discard(file?: Upload) { if (file) try { unlinkSync(file.path); } catch { /* gone */ } }
export const safeName = (n: string) => n.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 120) || 'file';

/** Stream a private file as a download; never inline-render user uploads. */
export function sendPrivate(res: Response, key: string, name: string, mime = 'application/octet-stream') {
  const file = path.join(STORAGE_ROOT, key);
  if (!file.startsWith(STORAGE_ROOT + path.sep)) throw Errors.notFound();
  let size: number;
  try { size = statSync(file).size; } catch { throw Errors.notFound(); }
  res.set({ 'Content-Type': mime, 'Content-Length': String(size), 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(safeName(name))}`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
  createReadStream(file).pipe(res);
}
/** Stream an authenticated image for an in-app preview without making it public. */
export function sendPrivateInline(res: Response, key: string, name: string, mime = 'application/octet-stream') {
  const file = path.join(STORAGE_ROOT, key);
  if (!file.startsWith(STORAGE_ROOT + path.sep)) throw Errors.notFound();
  let size: number;
  try { size = statSync(file).size; } catch { throw Errors.notFound(); }
  res.set({ 'Content-Type': mime, 'Content-Length': String(size), 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(safeName(name))}`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
  createReadStream(file).pipe(res);
}
export function readPrivateBytes(key: string) {
  const file = path.resolve(STORAGE_ROOT, key);
  if (!file.startsWith(STORAGE_ROOT + path.sep)) throw Errors.notFound();
  try { return readFileSync(file); } catch { throw Errors.notFound(); }
}
export function readPrivateBytesOptional(key: string) {
  const file = path.resolve(STORAGE_ROOT, key);
  if (!file.startsWith(STORAGE_ROOT + path.sep)) return null;
  try { return readFileSync(file); } catch { return null; }
}
export function sendPrivateInlineBytes(res: Response, data: Uint8Array, name: string, mime = 'application/octet-stream') {
  res.set({ 'Content-Type': mime, 'Content-Length': String(data.byteLength), 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(safeName(name))}`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
  res.send(Buffer.from(data));
}
export const mimeOf = (name: string) => ({ pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' } as Record<string, string>)[name.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';
