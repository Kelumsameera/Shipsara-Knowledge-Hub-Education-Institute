// Backups: super-admin only, honest when pg_dump is missing, no path traversal, encrypted file round-trip when available.
import { isolatedApi } from './_guard.mjs';
const API = await isolatedApi();
let pass = 0, fail = 0;
const check = (n, c, x = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let b = null; try { b = t ? JSON.parse(t) : null; } catch {} return { status: r.status, body: b, raw: t };
}
for (let i = 0; i < 40; i++) { try { if ((await fetch(API + '/health/live')).ok) break; } catch {} await sleep(1000); }
const login = async (id) => (await call('POST', '/auth/login', null, { identifier: id, password: 'Shipsara@2026' })).body?.data?.accessToken;
const [sup, admin, teacher] = await Promise.all(['superadmin@dev.skh.local', 'admin@dev.skh.local', 'teacher@dev.skh.local'].map(login));

check('institute admin cannot list backups', (await call('GET', '/admin/backups', admin)).status === 403);
check('teacher cannot create backups', (await call('POST', '/admin/backups', teacher)).status === 403);
const l = await call('GET', '/admin/backups', sup);
check('super admin lists backups with tool status', l.status === 200 && typeof l.body.data.tool.available === 'boolean' && l.body.data.encrypted === true);
check('storage status reported without secrets', typeof l.body.data.storage?.configured === 'boolean' && !JSON.stringify(l.body.data).includes(process.env.E2E_S3_SECRET));
check('verify unknown backup is 404', (await call('POST', '/admin/backups/20990101T000000Z-deadbeef/verify', sup)).status === 404);
check('path traversal id refused', [400, 404].includes((await call('GET', '/admin/backups/..%2F..%2F.env/download', sup)).status));
check('unknown backup id not found', (await call('DELETE', '/admin/backups/20990101T000000Z-deadbeef', sup)).status === 404);
if (!l.body.data.tool.available) {
  const c = await call('POST', '/admin/backups', sup);
  check('without pg_dump, creation is refused honestly', c.status === 400 && c.body.error.code === 'BACKUP_TOOL_MISSING');
  console.log('NOTE  pg_dump not installed here: encrypted dump + restore round-trip NOT exercised.');
} else {
  if (process.env.E2E_S3_ENDPOINT) {
    // Backups are copied only to storage whose current settings passed the connection test.
    const t = await call('POST', '/admin/integrations/STORAGE/test', sup);
    check('storage connection test passes before remote backups', t.status === 200 && t.body.data.ok === true, t.raw.slice(0, 300));
  }
  const c = await call('POST', '/admin/backups', sup);
  check('backup started', c.status === 202);
  let m; for (let i = 0; i < 60; i++) { await sleep(1000); m = (await call('GET', '/admin/backups', sup)).body.data.items.find((x) => x.id === c.body.data.id); if (m?.status !== 'RUNNING') break; }
  check('backup completed', m?.status === 'DONE', JSON.stringify(m));
  const dl = await fetch(`${API}/admin/backups/${m.id}/download`, { headers: { authorization: `Bearer ${sup}` } });
  const buf = Buffer.from(await dl.arrayBuffer());
  check('download is encrypted (magic header, no PGDMP plaintext)', buf.subarray(0, 7).toString() === 'SKHBAK1' && !buf.includes(Buffer.from('PGDMP')));
  const v = await call('POST', `/admin/backups/${m.id}/verify`, sup);
  check('backup verifies (decrypts, authenticates, is a pg_dump archive)', v.status === 201 && v.body.data.ok === true, JSON.stringify(v.body));
  check('teacher cannot verify backups', (await call('POST', `/admin/backups/${m.id}/verify`, teacher)).status === 403);
  if (process.env.E2E_S3_ENDPOINT) {
    let r; for (let i = 0; i < 30; i++) { await sleep(1000); r = (await call('GET', '/admin/backups', sup)).body.data.items.find((x) => x.id === m.id); if (r?.remote || r?.remoteError) break; }
    check('backup copied to object storage and confirmed', !!r?.remote?.verifiedAt, JSON.stringify(r));
  }
  check('downloaded file verifies against stored checksum', !m.sha256 || (await import('node:crypto')).createHash('sha256').update(buf).digest('hex') === m.sha256);
  if (process.env.PG_BIN) {
    // Restore into a brand-new LOCAL database and compare with the source; never touches the source database.
    const { mkdtempSync, writeFileSync } = await import('node:fs'); const os = await import('node:os'); const pth = await import('node:path'); const { spawnSync } = await import('node:child_process');
    const f = pth.join(mkdtempSync(pth.join(os.tmpdir(), 'skh-bk-')), 'b.skhbak'); writeFileSync(f, buf);
    const adminUrl = new URL(process.env.DATABASE_URL); adminUrl.pathname = '/postgres'; adminUrl.search = '';
    const src = new URL(process.env.DATABASE_URL); src.search = '';
    const r = spawnSync(process.execPath, [pth.resolve('scripts/backup/restore-drill.mjs'), f, adminUrl.href, '--compare', src.href], { env: process.env, encoding: 'utf8' });
    let rep = null; try { rep = JSON.parse(r.stdout.trim().split(String.fromCharCode(10)).pop()); } catch {}
    check('backup restores into an isolated database (all migrations, tables)', !!rep && rep.tables > 50 && rep.migrations > 0 && rep.database.startsWith('skh_restore_drill_'), (r.stdout + r.stderr).slice(0, 600));
    check('all foreign keys re-validated on restored data', !!rep && rep.foreignKeys > 0 && rep.foreignKeysRevalidated === rep.foreignKeys);
    const volatile = new Set(['AuditLog', 'Session', 'RefreshToken', 'SystemSetting', 'OutboxEvent', 'NotificationDelivery', 'LoginAttempt']);
    const bad = (rep?.compare?.mismatches ?? []).filter((x) => !volatile.has(x.table));
    check('restored row counts match the source (records preserved)', !!rep && bad.length === 0 && rep.counts.Student > 0 && rep.counts.User > 0, JSON.stringify(bad));
    check('drill refuses a non-local target', spawnSync(process.execPath, [pth.resolve('scripts/backup/restore-drill.mjs'), f, 'postgresql://u:p@db.example.com/postgres'], { env: process.env, encoding: 'utf8' }).status === 2);
  }
  check('test backup removed', (await call('DELETE', `/admin/backups/${m.id}`, sup)).status === 204);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
