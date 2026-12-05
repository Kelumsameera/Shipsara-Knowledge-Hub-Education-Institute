#!/usr/bin/env node
// Decrypts a Sipsara backup (.skhbak) into a pg_dump custom-format archive. It does NOT touch any database.
//   APP_ENCRYPTION_KEY=<same key as the API> node scripts/backup/restore.mjs <in.skhbak> <out.dump>
// Then restore into an EMPTY database you have chosen deliberately, e.g.:
//   pg_restore --no-owner --no-privileges --dbname "<target url>" <out.dump>
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createDecipheriv, hkdfSync } from 'node:crypto';

const [input, output] = process.argv.slice(2);
if (!input || !output) { console.error('usage: node scripts/backup/restore.mjs <in.skhbak> <out.dump>'); process.exit(2); }
if (existsSync(output)) { console.error(`refusing to overwrite ${output}`); process.exit(2); }
const raw = Buffer.from(process.env.APP_ENCRYPTION_KEY ?? '', 'base64');
if (raw.length !== 32) { console.error('APP_ENCRYPTION_KEY must be the 32-byte base64 key used when the backup was made'); process.exit(2); }
const MAGIC = Buffer.from('SKHBAK1');
const buf = readFileSync(input);
if (!buf.subarray(0, MAGIC.length).equals(MAGIC)) { console.error('not a Sipsara backup file'); process.exit(1); }
const iv = buf.subarray(MAGIC.length, MAGIC.length + 12);
const tag = buf.subarray(buf.length - 16);
const body = buf.subarray(MAGIC.length + 12, buf.length - 16);
const key = Buffer.from(hkdfSync('sha256', raw, Buffer.alloc(0), Buffer.from('skh-backup-v1'), 32));
const d = createDecipheriv('aes-256-gcm', key, iv); d.setAuthTag(tag);
let plain;
try { plain = Buffer.concat([d.update(body), d.final()]); }
catch { console.error('authentication failed: wrong key or the file was modified'); process.exit(1); }
if (plain.subarray(0, 5).toString('latin1') !== 'PGDMP') { console.error('decrypted data is not a pg_dump archive'); process.exit(1); }
writeFileSync(output, plain, { mode: 0o600 });
console.log(`decrypted ${plain.length} bytes to ${output}. Restore with pg_restore into an empty database.`);
