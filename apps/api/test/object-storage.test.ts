import { describe, expect, it } from 'vitest';
import { Readable } from 'node:stream';
import { createCipheriv, randomBytes } from 'node:crypto';
import { BACKUP_MAGIC, verifyBackupStream } from '../src/modules/portal/backup.controller';
import { objectStoreConfigured, objectStoreInfo, partPlan } from '../src/common/objectStore';

const key = randomBytes(32);
function makeBackup(plain: Buffer, k = key) {
  const iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', k, iv);
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([BACKUP_MAGIC, iv, body, c.getAuthTag()]);
}
/** Streams a buffer in irregular chunk sizes to exercise boundary handling. */
const chunked = (b: Buffer, sizes = [1, 3, 7, 19, 64, 5]) => {
  const parts: Buffer[] = []; let i = 0; let n = 0;
  while (i < b.length) { const s = sizes[n++ % sizes.length]; parts.push(b.subarray(i, i + s)); i += s; }
  return Readable.from(parts);
};
const dump = Buffer.concat([Buffer.from('PGDMP'), randomBytes(5000)]);

describe('backup verification', () => {
  it('accepts an intact archive streamed in odd chunks', async () => {
    const b = makeBackup(dump);
    expect(await verifyBackupStream(chunked(b), b.length, key)).toEqual({ ok: true });
    expect(await verifyBackupStream(Readable.from([b]), b.length, key)).toEqual({ ok: true });
  });
  it('rejects a modified byte', async () => {
    const b = makeBackup(dump); b[BACKUP_MAGIC.length + 12 + 100] ^= 1;
    expect((await verifyBackupStream(chunked(b), b.length, key)).error).toBe('AUTH_FAILED');
  });
  it('rejects the wrong key', async () => {
    const b = makeBackup(dump);
    expect((await verifyBackupStream(chunked(b), b.length, randomBytes(32))).error).toBe('AUTH_FAILED');
  });
  it('rejects non-backups, truncation and non-pg_dump content', async () => {
    const junk = randomBytes(200);
    expect((await verifyBackupStream(Readable.from([junk]), junk.length, key)).error).toBe('NOT_A_BACKUP');
    const b = makeBackup(dump); const cut = b.subarray(0, b.length - 10);
    expect((await verifyBackupStream(Readable.from([cut]), b.length, key)).ok).toBe(false);
    const other = makeBackup(Buffer.from('hello world, not a dump'));
    expect((await verifyBackupStream(chunked(other), other.length, key)).error).toBe('NOT_PG_DUMP');
  });
});

describe('object storage configuration', () => {
  it('is off unless bucket and both keys are set, and never reports secrets', () => {
    expect(objectStoreConfigured({})).toBe(false);
    expect(objectStoreConfigured({ S3_BUCKET: 'b', S3_ACCESS_KEY_ID: 'k' })).toBe(false);
    const env = { S3_BUCKET: 'b', S3_ACCESS_KEY_ID: 'AKIA-secret-id', S3_SECRET_ACCESS_KEY: 'very-secret', S3_ENDPOINT: 'https://acc.r2.cloudflarestorage.com' };
    expect(objectStoreConfigured(env)).toBe(true);
    const info = JSON.stringify(objectStoreInfo(env));
    expect(info).not.toContain('very-secret'); expect(info).not.toContain('AKIA-secret-id');
    expect(info).toContain('acc.r2.cloudflarestorage.com');
  });
  it('plans multipart parts within S3 limits', () => {
    expect(partPlan(1)).toEqual({ partSize: 16 * 1024 ** 2, partCount: 1 });
    const two = partPlan(2 * 1024 ** 3);
    expect(two.partCount).toBe(128); expect(two.partSize).toBeGreaterThanOrEqual(5 * 1024 ** 2);
    const huge = partPlan(5 * 1024 ** 4);
    expect(huge.partCount).toBeLessThanOrEqual(10_000);
  });
});
