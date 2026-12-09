// End-to-end smoke against a running API with seeded dev data. Usage: node tests/e2e/smoke.mjs
import { isolatedApi } from './_guard.mjs';
const API = await isolatedApi();
const PW = 'Shipsara@2026';
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${cond ? '' : extra}`); };
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 429 && !path.includes('wrong')) { await new Promise((res) => setTimeout(res, 15000)); return call(method, path, token, body); }
  const text = await r.text(); return { status: r.status, body: text ? JSON.parse(text) : null };
}
const login = async (identifier) => (await call('POST', '/auth/login', null, { identifier, password: PW })).body?.data?.accessToken;
const uuid = () => crypto.randomUUID();

for (let i = 0; i < 30; i++) { try { if ((await fetch(API + '/health/live')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 1000)); }
check('health ready', (await call('GET', '/health/ready')).status === 200);
check('bad password rejected', (await call('POST', '/auth/login', null, { identifier: 'scanner@dev.skh.local', password: 'wrong-pass1' })).status === 401);

const scanner = await login('scanner@dev.skh.local');
const student = await login('SKH-2026-000001');           // student ID login
const parent = await login('parent@dev.skh.local');
const teacher = await login('teacher@dev.skh.local');
const admin = await login('admin@dev.skh.local');
check('logins (scanner/student/parent/teacher/admin)', [scanner, student, parent, teacher, admin].every(Boolean));

check('unauthenticated blocked', (await call('GET', '/students')).status === 401);
check('student cannot list students', (await call('GET', '/students', student)).status === 403);
const list = await call('GET', '/students?q=SKH-2026-000001', admin);
const sid = list.body.data[0]?.id;
check('admin lists students', list.status === 200 && !!sid);
check('parent sees own child', (await call('GET', `/students/${sid}`, parent)).status === 200);
check('teacher sees enrolled student', (await call('GET', `/students/${sid}`, teacher)).status === 200);

// Workflow A: registration → approval → student ID
const branchId = (await call('GET', `/students/${sid}`, admin)).body.data.branch.id;
const app = await call('POST', '/students/apply', null, {
  branchId, fullNameEn: `Test Applicant ${Date.now()}`, dateOfBirth: '2011-02-03',
  guardian: { fullName: 'Test Guardian', phone: `07${Math.floor(10000000 + Math.random() * 89999999)}`, relation: 'MOTHER' }, consentDataProcessing: true,
});
check('public application accepted', app.status === 201, JSON.stringify(app.body));
const newId = app.body?.data?.id;
check('parent cannot see unrelated applicant', (await call('GET', `/students/${newId}`, parent)).status === 403);
check('scanner cannot approve', (await call('POST', `/students/${newId}/approve`, scanner)).status === 403);
const appr = await call('POST', `/students/${newId}/approve`, admin);
check('admin approves → student number', appr.status === 201 && /^SKH-\d{4}-\d{6}$/.test(appr.body?.data?.studentNo), JSON.stringify(appr.body));
check('double approval refused', (await call('POST', `/students/${newId}/approve`, admin)).status === 409);

// Workflow B: QR attendance
const sessions = await call('GET', '/attendance/sessions/active', scanner);
// Use the seeded class the seeded student is enrolled in; other suites may add active sessions for their own classes.
const sessionId = (sessions.body?.data?.find((x) => x.class?.code === 'G11-MATH-A') ?? sessions.body?.data?.[0])?.id;
check('scanner sees active session', !!sessionId, JSON.stringify(sessions.body));
const qr = (await call('GET', '/attendance/my-qr', student)).body?.data?.qr;
check('student gets signed QR', /^D1\./.test(qr ?? ''));
await call('POST', `/attendance/sessions/${sessionId}/close`, scanner);
check('scan refused while session closed', (await call('POST', '/attendance/scan', scanner, { sessionId, qr, direction: 'IN', idempotencyKey: uuid(), deviceTime: new Date() })).status === 409);
check('open session', (await call('POST', `/attendance/sessions/${sessionId}/open`, scanner)).status === 204);
const key = uuid();
const s1 = await call('POST', '/attendance/scan', scanner, { sessionId, qr, direction: 'IN', idempotencyKey: key, deviceTime: new Date() });
check('check-in recorded (or already present from earlier run)', s1.status === 200 && ['RECORDED', 'DUPLICATE'].includes(s1.body.data.status), JSON.stringify(s1.body));
const replay = await call('POST', '/attendance/scan', scanner, { sessionId, qr, direction: 'IN', idempotencyKey: key, deviceTime: new Date() });
check('idempotent replay → DUPLICATE', replay.body?.data?.status === 'DUPLICATE');
const dbl = await call('POST', '/attendance/scan', scanner, { sessionId, studentNo: 'SKH-2026-000001', direction: 'IN', idempotencyKey: uuid(), deviceTime: new Date() });
check('second physical scan → DUPLICATE, no new check-in', dbl.body?.data?.status === 'DUPLICATE');
check('tampered QR rejected', (await call('POST', '/attendance/scan', scanner, { sessionId, qr: qr.slice(0, -2) + 'xx', direction: 'IN', idempotencyKey: uuid(), deviceTime: new Date() })).status === 400);
const notEnrolled = await call('POST', '/attendance/scan', scanner, { sessionId, studentNo: appr.body.data.studentNo, direction: 'IN', idempotencyKey: uuid(), deviceTime: new Date() });
check('non-enrolled student refused', notEnrolled.status === 403);
check('parent sees attendance history', (await call('GET', `/attendance/students/${sid}`, parent)).status === 200);
check('parent cannot scan', (await call('POST', '/attendance/scan', parent, { sessionId, qr, direction: 'IN', idempotencyKey: uuid(), deviceTime: new Date() })).status === 403);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
