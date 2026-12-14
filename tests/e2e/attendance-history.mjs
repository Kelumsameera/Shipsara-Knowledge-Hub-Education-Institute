// Attendance history + corrections trail, on test-owned class/session/student only.
import { colomboAt } from './_fixtures.mjs';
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
for (let i = 0; i < 40; i++) { try { if ((await fetch(API + '/health/live')).ok) break; } catch {} await sleep(1000); }
const login = async (id) => (await call('POST', '/auth/login', null, { identifier: id, password: 'Shipsara@2026' })).body?.data?.accessToken;
const [admin, teacher, parent] = await Promise.all(['admin@dev.skh.local', 'teacher@dev.skh.local', 'parent@dev.skh.local'].map(login));
const tag = Date.now().toString(36).toUpperCase().slice(-5);
const branchId = (await call('GET', '/students?pageSize=1', admin)).body.data[0].branchId;
const subjectId = (await call('GET', '/academics/subjects', admin)).body.data[0].id;
const cls = await call('POST', '/classes', admin, { code: `AH-${tag}`, nameEn: `History Class ${tag}`, branchId, subjectId, capacity: 30, monthlyFee: 0, mode: 'PHYSICAL' });
const day = colomboAt(60 * 24 * 3).date;
const ses = await call('POST', `/classes/${cls.body.data.id}/sessions`, admin, { date: day, startTime: '10:00', endTime: '11:00' });
check('test class + session created', cls.status === 201 && ses.status === 201, ses.raw);
const app = await call('POST', '/students/apply', null, { branchId, fullNameEn: `History Test ${tag}`, dateOfBirth: '2012-01-01', guardian: { fullName: 'History Parent', phone: `07${Math.floor(10000000 + Math.random() * 89999999)}`, relation: 'MOTHER' }, consentDataProcessing: true });
const sid = app.body.data.id;
await call('POST', `/students/${sid}/approve`, admin);

const correction = `/attendance/sessions/${ses.body.data.id}/correct`;
check('no correction before enrollment', (await call('POST', correction, admin, { studentId: sid, status: 'PRESENT', reason: 'No enrollment' })).status === 403);
check('enroll history student', (await call('POST', `/students/${sid}/enrollments`, admin, { classId: cls.body.data.id })).status === 201);

check('reason is required', (await call('POST', `/attendance/sessions/${ses.body.data.id}/correct`, admin, { studentId: sid, status: 'EXCUSED', reason: '' })).status === 400);
check('teacher of another class cannot correct', [403, 404].includes((await call('POST', `/attendance/sessions/${ses.body.data.id}/correct`, teacher, { studentId: sid, status: 'EXCUSED', reason: 'not mine' })).status));
check('admin corrects to EXCUSED', (await call('POST', `/attendance/sessions/${ses.body.data.id}/correct`, admin, { studentId: sid, status: 'EXCUSED', reason: `Medical note ${tag}` })).status === 204);
check('second correction to PRESENT', (await call('POST', `/attendance/sessions/${ses.body.data.id}/correct`, admin, { studentId: sid, status: 'PRESENT', reason: `Scanner fault ${tag}` })).status === 204);

const rec = await call('GET', `/attendance/records?classId=${cls.body.data.id}`, admin);
check('history shows the current status', rec.status === 200 && rec.body.data.length === 1 && rec.body.data[0].status === 'PRESENT', rec.raw);
check('history filter by status', (await call('GET', `/attendance/records?classId=${cls.body.data.id}&status=ABSENT`, admin)).body.data.length === 0);
check('history search by student ID-name', (await call('GET', `/attendance/records?q=History Test ${tag}`, admin)).body.data.length === 1);
check('teacher does not see other classes in history', (await call('GET', `/attendance/records?classId=${cls.body.data.id}`, teacher)).body.data.length === 0);
check('parent cannot read history list', (await call('GET', '/attendance/records', parent)).status === 403);

const cor = await call('GET', `/attendance/corrections?q=History Test ${tag}`, admin);
const mine = cor.body.data;
check('both corrections kept (append-only)', mine.length === 2, cor.raw);
check('trail has reason, actor and before/after', mine[0].reason === `Scanner fault ${tag}` && mine[0].from === 'EXCUSED' && mine[0].to === 'PRESENT' && !!mine[0].recordedBy, JSON.stringify(mine[0]));
check('earlier correction preserved', mine[1].to === 'EXCUSED' && mine[1].reason === `Medical note ${tag}`);
check('invalid status filter rejected', (await call('GET', '/attendance/records?status=HACKED', admin)).status === 400);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
