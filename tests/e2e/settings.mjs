// Institute settings + integrations: validation, audit, secrets never returned, permission checks.
import { isolatedApi } from './_guard.mjs';
const API = await isolatedApi();
let pass = 0, fail = 0;
const check = (n, c, x = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`); };
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 429) { await new Promise((res) => setTimeout(res, 15000)); return call(method, path, token, body); }
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null, raw: t };
}
const login = async (id) => (await call('POST', '/auth/login', null, { identifier: id, password: 'Shipsara@2026' })).body?.data?.accessToken;
for (let i = 0; i < 40; i++) { try { if ((await fetch(API + '/health/live')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 1000)); }
const [admin, teacher, accountant, sup] = await Promise.all(['admin@dev.skh.local', 'teacher@dev.skh.local', 'accountant@dev.skh.local', 'superadmin@dev.skh.local'].map(login));

const all = await call('GET', '/admin/settings', admin);
check('admin reads settings with defaults', all.status === 200 && typeof all.body.data['settings.attendance'].lateGraceMinutes === 'number');
check('teacher cannot read settings', (await call('GET', '/admin/settings', teacher)).status === 403);
const before = all.body.data['settings.attendance'];
check('invalid value rejected with field details', (await call('PUT', '/admin/settings/settings.attendance', admin, { lateGraceMinutes: 999 })).body?.error?.details?.[0]?.path === 'lateGraceMinutes');
check('unknown field rejected', (await call('PUT', '/admin/settings/settings.attendance', admin, { lateGraceMinutes: 5, hack: true })).status === 400);
check('unknown setting rejected', (await call('PUT', '/admin/settings/settings.evil', admin, {})).status === 400);
check('bad ID format rejected', (await call('PUT', '/admin/settings/settings.academic', admin, { studentIdFormat: 'X-{SEQ2}' })).status === 400);
check('valid change saved', (await call('PUT', '/admin/settings/settings.attendance', admin, { lateGraceMinutes: 12 })).status === 200);
check('change is effective', (await call('GET', '/admin/settings', admin)).body.data['settings.attendance'].lateGraceMinutes === 12);
await call('PUT', '/admin/settings/settings.attendance', admin, { lateGraceMinutes: before.lateGraceMinutes });
const au = (await call('GET', '/admin/audit?action=settings.updated&pageSize=5', admin)).body.data;
check('settings change audited with before/after', au.some((x) => x.resourceId === 'settings.attendance' && x.changes?.after));
check('contact phone must be Sri Lankan format', (await call('PUT', '/admin/settings/institute.contact', admin, { phone: '12345' })).status === 400);

// Integrations
const ints = await call('GET', '/admin/integrations', sup);
check('integrations listed', ints.status === 200 && ints.body.data.map((x) => x.kind).join() === 'SMS,SMTP,ZOOM,STORAGE,PAYHERE');
check('accountant cannot manage integrations', (await call('GET', '/admin/integrations', accountant)).status === 403);
check('institute admin cannot manage integrations (super admin only)', (await call('GET', '/admin/integrations', admin)).status === 403);
const SECRET = 'sk_e2e_' + Math.random().toString(36).slice(2) + 'WXYZ';
check('enabling with missing required fields refused', (await call('PUT', '/admin/integrations/SMS', sup, { provider: 'notifylk', isEnabled: true, isSandbox: true, config: { userId: '123' }, secrets: {} })).body?.error?.code === 'MISSING_FIELDS');
check('unknown field refused', (await call('PUT', '/admin/integrations/SMS', sup, { provider: 'notifylk', isEnabled: false, isSandbox: true, config: { evil: 'x' }, secrets: {} })).status === 400);
check('unknown provider refused', (await call('PUT', '/admin/integrations/SMS', sup, { provider: 'other', isEnabled: false, isSandbox: true, config: {}, secrets: {} })).status === 400);
// Saved disabled so the worker never tries these test credentials.
const sv = await call('PUT', '/admin/integrations/SMS', sup, { provider: 'notifylk', isEnabled: false, isSandbox: true, config: { userId: 'e2e-user', senderId: 'SIPSARA' }, secrets: { apiKey: SECRET } });
check('save integration (disabled)', sv.status === 200, sv.raw);
check('secret never returned (masked only)', !sv.raw.includes(SECRET) && sv.body.data.secrets.apiKey === '••••WXYZ', sv.raw);
const again = await call('GET', '/admin/integrations', sup);
check('list never contains secret', !again.raw.includes(SECRET));
const keep = await call('PUT', '/admin/integrations/SMS', sup, { provider: 'notifylk', isEnabled: false, isSandbox: true, config: { userId: 'e2e-user', senderId: 'SIPSARA' }, secrets: { apiKey: '' } });
check('empty secret keeps stored value', keep.body.data.secrets.apiKey === '••••WXYZ');
const aud = await call('GET', '/admin/audit?action=integration.updated&pageSize=5', sup);
check('integration change audited without secret value', aud.body.data.some((x) => x.resourceId === 'SMS') && !aud.raw.includes(SECRET));
const test = await call('POST', '/admin/integrations/PAYHERE/test', sup);
check('PayHere test is honest (never claims success)', test.status === 200 && test.body.data.ok === false && ['NOT_CONFIGURED', 'NOT_VERIFIABLE'].includes(test.body.data.code), test.raw);
const t2 = await call('POST', '/admin/integrations/SMS/test', sup);
check('SMS test not claimed when disabled', t2.body.data.ok === false, t2.raw);
check('public settings expose only contact/branding', Object.keys((await call('GET', '/public/settings')).body.data).every((k) => k.startsWith('institute.')));
console.log(`\n${pass} passed, ${fail} failed`);
