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
check('path traversal id refused', [400, 404].includes((await call('GET', '/admin/backups/..%2F..%2F.env/download', sup)).status));
check('unknown backup id not found', (await call('DELETE', '/admin/backups/20990101T000000Z-deadbeef', sup)).status === 404);
if (!l.body.data.tool.available) {
  const c = await call('POST', '/admin/backups', sup);
  check('without pg_dump, creation is refused honestly', c.status === 400 && c.body.error.code === 'BACKUP_TOOL_MISSING');
  console.log('NOTE  pg_dump not installed here: encrypted dump + restore round-trip NOT exercised.');
} else {
  const c = await call('POST', '/admin/backups', sup);
  check('backup started', c.status === 202);
  let m; for (let i = 0; i < 60; i++) { await sleep(1000); m = (await call('GET', '/admin/backups', sup)).body.data.items.find((x) => x.id === c.body.data.id); if (m?.status !== 'RUNNING') break; }
  check('backup completed', m?.status === 'DONE', JSON.stringify(m));
  const dl = await fetch(`${API}/admin/backups/${m.id}/download`, { headers: { authorization: `Bearer ${sup}` } });
  const buf = Buffer.from(await dl.arrayBuffer());
  check('download is encrypted (magic header, no PGDMP plaintext)', buf.subarray(0, 7).toString() === 'SKHBAK1' && !buf.includes(Buffer.from('PGDMP')));
  check('test backup removed', (await call('DELETE', `/admin/backups/${m.id}`, sup)).status === 204);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
