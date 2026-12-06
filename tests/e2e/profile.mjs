// Self-service profile: name, photo, verified contact change, takeover prevention. Uses a test-owned teacher.
import { readFileSync } from 'node:fs';
import { workerLog, createTeacher } from './_fixtures.mjs';
import { isolatedApi } from './_guard.mjs';
const API = await isolatedApi();
let pass = 0, fail = 0;
const check = (n, c, x = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 429) { await sleep(20000); return call(method, path, token, body); }
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null, raw: t };
}
async function codeFor(target, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const lines = readFileSync(workerLog(), 'utf8').split(/\r?\n/);
    for (let i = lines.length - 2; i >= 0; i--) if (lines[i].startsWith('[DEV ') && lines[i].includes(`to=${target}`)) { const m = lines[i + 1]?.match(/\b(\d{6})\b/); if (m) return m[1]; }
    await sleep(500);
  }
  return null;
}
for (let i = 0; i < 40; i++) { try { if ((await fetch(API + '/health/live')).ok) break; } catch {} await sleep(1000); }
const admin = (await call('POST', '/auth/login', null, { identifier: 'admin@dev.skh.local', password: 'Shipsara@2026' })).body.data.accessToken;
const tag = Math.random().toString(36).slice(2, 8).toUpperCase();
const T = await createTeacher(call, admin, tag);

const p = await call('GET', '/auth/profile', T.token);
check('read own profile', p.status === 200 && p.body.data.email?.startsWith('e2e-teacher-') && p.body.data.hasPhoto === false);
check('profile response has no internal keys', !('photoKey' in p.body.data) && !('passwordHash' in p.body.data) && !('mfaSecret' in p.body.data));
check('name too short rejected', (await call('PATCH', '/auth/profile', T.token, { displayName: 'x' })).status === 400);
check('update display name', (await call('PATCH', '/auth/profile', T.token, { displayName: `E2E Renamed ${tag}` })).body?.data?.displayName === `E2E Renamed ${tag}`);
check('unknown fields cannot be set', (await call('PATCH', '/auth/profile', T.token, { displayName: 'Valid Name', status: 'ACTIVE', email: 'x@y.z' })).status === 400 || (await call('GET', '/auth/profile', T.token)).body.data.email === p.body.data.email);

// Takeover prevention
check('taking an existing email refused', (await call('POST', '/auth/profile/contact', T.token, { kind: 'email', value: 'ADMIN@dev.skh.local' })).body?.error?.code === 'CONTACT_IN_USE');
check('malformed phone refused', (await call('POST', '/auth/profile/contact', T.token, { kind: 'phone', value: '12345' })).status === 400);

// Email change: code goes to the NEW address only
const newEmail = `e2e-new-${tag.toLowerCase()}@dev.skh.local`;
const rq = await call('POST', '/auth/profile/contact', T.token, { kind: 'email', value: newEmail });
check('change requested', rq.status === 202 && rq.body.data.target === newEmail, rq.raw);
check('email not changed before confirmation', (await call('GET', '/auth/profile', T.token)).body.data.email === p.body.data.email);
const code = await codeFor(newEmail);
check('code delivered to the new address', !!code);
const wrong = code === '000000' ? '111111' : '000000';
check('wrong code refused', (await call('POST', '/auth/profile/contact/confirm', T.token, { kind: 'email', code: wrong })).body?.error?.code === 'CODE_INVALID');
check('another user cannot use my code', (await call('POST', '/auth/profile/contact/confirm', admin, { kind: 'email', code })).body?.error?.code === 'CODE_INVALID');
const cf = await call('POST', '/auth/profile/contact/confirm', T.token, { kind: 'email', code });
check('correct code confirms change', cf.status === 200 && cf.body.data.value === newEmail, cf.raw);
const after = (await call('GET', '/auth/profile', T.token)).body.data;
check('email changed and verified', after.email === newEmail && !!after.emailVerifiedAt);
check('code cannot be reused', (await call('POST', '/auth/profile/contact/confirm', T.token, { kind: 'email', code })).body?.error?.code === 'CODE_INVALID');
check('login works with the new email', (await call('POST', '/auth/login', null, { identifier: newEmail, password: 'TeacherPass123' })).status === 200);
const outbox = await call('GET', `/admin/audit?action=profile.contact_changed&pageSize=5`, admin);
check('contact change audited without the code', outbox.status === 200 && outbox.body.data.some((x) => x.resourceId === after.id) && !JSON.stringify(outbox.body.data).includes(code));

// Brute-force lockout
await call('POST', '/auth/profile/contact', T.token, { kind: 'phone', value: '0771' + String(Math.floor(Math.random() * 900000) + 100000) });
for (let i = 0; i < 5; i++) await call('POST', '/auth/profile/contact/confirm', T.token, { kind: 'phone', code: '999999' === code ? '888888' : '999999' });
check('code locked after 5 wrong attempts', (await call('GET', '/auth/profile', T.token)).body.data.pending.every((x) => x.kind !== 'phone'));

// Photo
const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
const up = async (buf, type, name) => { const fd = new FormData(); fd.append('file', new Blob([buf], { type }), name); const r = await fetch(API + '/auth/profile/photo', { method: 'POST', headers: { authorization: `Bearer ${T.token}` }, body: fd }); return r.status; };
check('fake image refused', (await up(Buffer.from('not an image at all'), 'image/png', 'x.png')) === 400);
check('non-image type refused', (await up(Buffer.from('%PDF-1.4'), 'application/pdf', 'x.pdf')) === 400);
check('photo uploaded', (await up(png, 'image/png', 'me.png')) === 201);
const ph = await fetch(API + '/auth/profile/photo', { headers: { authorization: `Bearer ${T.token}` } });
check('own photo served with nosniff', ph.status === 200 && ph.headers.get('x-content-type-options') === 'nosniff' && ph.headers.get('content-type') === 'image/png');
check('photo removed', (await call('DELETE', '/auth/profile/photo', T.token)).status === 204 && (await call('GET', '/auth/profile', T.token)).body.data.hasPhoto === false);
check('anonymous cannot read profile', (await call('GET', '/auth/profile', null)).status === 401);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
