#!/usr/bin/env node
// Restore drill: proves a Sipsara backup (.skhbak) can actually be restored, WITHOUT touching any live database.
//   APP_ENCRYPTION_KEY=<key> PG_BIN=<dir with pg_restore/psql> \
//   node scripts/backup/restore-drill.mjs <in.skhbak> <admin-url-of-a-LOCAL-server> [--compare <source-url>]
// It creates a brand-new database named skh_restore_drill_<random> on that LOCAL server (localhost/127.0.0.1 only),
// restores into it, checks tables, row counts and foreign-key integrity, prints a JSON report and drops the
// database again (pass --keep to inspect it). It refuses any non-local target, so it can never overwrite production.
import { spawnSync } from 'node:child_process';
import { createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const keep = args.includes('--keep');
const ci = args.indexOf('--compare'); const compareUrl = ci >= 0 ? args[ci + 1] : null;
const [input, adminUrl] = args.filter((a, i) => !a.startsWith('--') && i !== ci + 1);
const fail = (m, code = 1) => { console.error(m); process.exit(code); };
if (!input || !adminUrl) fail('usage: restore-drill.mjs <in.skhbak> <local-admin-url> [--compare <source-url>] [--keep]', 2);

const admin = new URL(adminUrl);
if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(admin.hostname)) fail('refusing: the restore target must be a LOCAL PostgreSQL server', 2);
const bin = (n) => path.join(process.env.PG_BIN ?? '', process.platform === 'win32' ? `${n}.exe` : n);
const pgEnv = (u) => ({ ...process.env, PGHOST: u.hostname.replace(/^\[|\]$/g, ''), PGPORT: u.port || '5432', PGUSER: decodeURIComponent(u.username), PGPASSWORD: decodeURIComponent(u.password), PGDATABASE: u.pathname.slice(1) || 'postgres' });
const run = (cmd, a, u, input) => {
  const r = spawnSync(bin(cmd), a, { env: pgEnv(u), encoding: 'utf8', input, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) fail(`${cmd}: ${r.error.message}`);
  return r;
};
// Throws (never exits) so the drill database is always dropped in `finally`.
const sql = (u, q) => { const r = run('psql', ['-X', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-c', q], u); if (r.status !== 0) throw new Error(`psql failed on ${u.pathname.slice(1)}: ${r.stderr.slice(0, 400)}`); return r.stdout.replace(/\r/g, '').trim(); }; // Windows psql writes CRLF

// 1. Decrypt in memory (AES-256-GCM authenticates the whole file).
const raw = Buffer.from(process.env.APP_ENCRYPTION_KEY ?? '', 'base64');
if (raw.length !== 32) fail('APP_ENCRYPTION_KEY must be the 32-byte base64 key used when the backup was made', 2);
const buf = readFileSync(input); const MAGIC = Buffer.from('SKHBAK1');
if (!buf.subarray(0, 7).equals(MAGIC)) fail('not a Sipsara backup');
const key = Buffer.from(hkdfSync('sha256', raw, Buffer.alloc(0), Buffer.from('skh-backup-v1'), 32));
const d = createDecipheriv('aes-256-gcm', key, buf.subarray(7, 19)); d.setAuthTag(buf.subarray(buf.length - 16));
let plain; try { plain = Buffer.concat([d.update(buf.subarray(19, buf.length - 16)), d.final()]); } catch { fail('authentication failed: wrong key or modified file'); }
if (plain.subarray(0, 5).toString('latin1') !== 'PGDMP') fail('decrypted data is not a pg_dump archive');
const dir = mkdtempSync(path.join(os.tmpdir(), 'skh-drill-')); const dump = path.join(dir, 'drill.dump');
writeFileSync(dump, plain, { mode: 0o600 });

// 2. Fresh, uniquely named database on the local server.
const db = `skh_restore_drill_${randomBytes(4).toString('hex')}`;
const target = new URL(admin.href); target.pathname = `/${db}`; target.search = '';
// UTF-8 explicitly: a server default such as WIN1252 cannot hold Sinhala text.
sql(admin, `CREATE DATABASE ${db} ENCODING 'UTF8' TEMPLATE template0 LC_COLLATE 'C' LC_CTYPE 'C'`);
const report = { database: db, archiveBytes: plain.length };
try {
  const r = run('pg_restore', ['--no-owner', '--no-privileges', '--exit-on-error', '--dbname', db, dump], admin);
  if (r.status !== 0) throw new Error(`pg_restore failed: ${r.stderr.slice(0, 600)}`);
  // 3. Tables, row counts, foreign keys.
  const schema = sql(target, "SELECT string_agg(DISTINCT table_schema, ',') FROM information_schema.tables WHERE table_name = '_prisma_migrations'") || 'public';
  const tables = sql(target, `SELECT table_name FROM information_schema.tables WHERE table_schema = '${schema}' AND table_type = 'BASE TABLE' ORDER BY 1`).split('\n').filter(Boolean);
  const counts = {}; for (const t of tables) counts[t] = Number(sql(target, `SELECT count(*) FROM "${schema}"."${t}"`));
  const fks = Number(sql(target, `SELECT count(*) FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE c.contype = 'f' AND n.nspname = '${schema}'`));
  // Re-validate every foreign key against the restored rows (fails if any child row points nowhere).
  const fkNames = sql(target, `SELECT conrelid::regclass || '|' || conname FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE c.contype = 'f' AND n.nspname = '${schema}'`).split('\n').filter(Boolean);
  for (const f of fkNames) { const [rel, name] = f.split('|'); sql(target, `ALTER TABLE ${rel} DROP CONSTRAINT "${name}", ADD CONSTRAINT "${name}" ${sql(target, `SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = '${name}' AND conrelid = '${rel}'::regclass`)}`); }
  const migrations = Number(sql(target, `SELECT count(*) FROM "${schema}"."_prisma_migrations" WHERE finished_at IS NOT NULL`));
  Object.assign(report, { schema, tables: tables.length, foreignKeys: fks, foreignKeysRevalidated: fkNames.length, migrations, rows: Object.values(counts).reduce((a, b) => a + b, 0), counts });
  if (compareUrl) {
    const src = new URL(compareUrl);
    const mismatch = [];
    for (const t of tables) { const n = Number(sql(src, `SELECT count(*) FROM "${schema}"."${t}"`)); if (n !== counts[t]) mismatch.push({ table: t, source: n, restored: counts[t] }); }
    report.compare = { mismatches: mismatch };
  }
  report.ok = tables.length > 0 && migrations > 0 && (!report.compare || report.compare.mismatches.length === 0);
} catch (e) { report.ok = false; report.error = String(e.message).slice(0, 600); }
finally {
  rmSync(dir, { recursive: true, force: true });
  if (!keep) sql(admin, `DROP DATABASE IF EXISTS ${db} WITH (FORCE)`); else report.kept = true;
}
console.log(JSON.stringify(report));
process.exit(report.ok ? 0 : 1);
