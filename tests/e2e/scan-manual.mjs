// Scanner session list covers the whole Colombo day, and manual marking by student ID works like a scan.
// Test-owned class, sessions and student only; deterministic at any time of day.
import { colomboAt, colomboTodayWindow, createTeacher } from './_fixtures.mjs';
import { isolatedApi } from './_guard.mjs';
const API = await isolatedApi();
let pass = 0, fail = 0;
const check = (n, c, x = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const uuid = () => crypto.randomUUID();
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 429) { await sleep(20000); return call(method, path, token, body); }
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null, raw: t };
}
for (let i = 0; i < 40; i++) { try { if ((await fetch(API + '/health/live')).ok) break; } catch {} await sleep(1000); }
const login = async (id) => (await call('POST', '/auth/login', null, { identifier: id, password: 'Shipsara@2026' })).body?.data?.accessToken;
const [admin, scanner, parent] = await Promise.all(['admin@dev.skh.local', 'scanner@dev.skh.local', 'parent@dev.skh.local'].map(login));
const tag = Date.now().toString(36).toUpperCase().slice(-5);
const branchId = (await call('GET', '/students?pageSize=1', admin)).body.data[0].branchId;
const subjectId = (await call('GET', '/academics/subjects', admin)).body.data[0].id;
const cls = await call('POST', '/classes', admin, { code: `SM-${tag}`, nameEn: `Manual Mark ${tag}`, branchId, subjectId, capacity: 30, monthlyFee: 0, mode: 'PHYSICAL' });
const classId = cls.body.data.id;

// A session later or earlier today but more than 2 h from now: the old ±2 h window would have hidden it.
const now = colomboAt(0); const hour = Number(now.time.slice(0, 2));
const far = hour >= 4 ? { startTime: '00:30', endTime: '01:00' } : { startTime: '22:00', endTime: '23:00' };
const farSes = await call('POST', `/classes/${classId}/sessions`, admin, { date: now.date, ...far });
const nowSes = await call('POST', `/classes/${classId}/sessions`, admin, colomboTodayWindow(5, 55));
check('test class and sessions created', cls.status === 201 && farSes.status === 201 && nowSes.status === 201, farSes.raw + nowSes.raw);

const active = (await call('GET', '/attendance/sessions/active', admin)).body.data.map((s) => s.id);
check('scanner lists a session later/earlier today (outside ±2 h)', active.includes(farSes.body.data.id));
check('scanner lists the session running now', active.includes(nowSes.body.data.id));
const tomorrow = colomboAt(60 * 24 * 2).date;
const futSes = await call('POST', `/classes/${classId}/sessions`, admin, { date: tomorrow, startTime: '10:00', endTime: '11:00' });
check('a session on another day is not listed', !(await call('GET', '/attendance/sessions/active', admin)).body.data.some((s) => s.id === futSes.body.data.id));

const app = await call('POST', '/students/apply', null, { branchId, fullNameEn: `Manual Test ${tag}`, dateOfBirth: '2012-02-02', guardian: { fullName: 'Manual Parent', phone: `07${Math.floor(10000000 + Math.random() * 89999999)}`, relation: 'MOTHER' }, consentDataProcessing: true });
const sid = app.body.data.id;
const studentNo = (await call('POST', `/students/${sid}/approve`, admin)).body.data.studentNo;
await call('POST', `/students/${sid}/enrollments`, admin, { classId });
const sessionId = nowSes.body.data.id;
check('manual mark refused while attendance is closed', (await call('POST', '/attendance/scan', scanner, { sessionId, studentNo, direction: 'IN', idempotencyKey: uuid(), deviceTime: new Date() })).status === 409);
check('scanner opens attendance', (await call('POST', `/attendance/sessions/${sessionId}/open`, scanner)).status === 204);
const inn = await call('POST', '/attendance/scan', scanner, { sessionId, studentNo, direction: 'IN', idempotencyKey: uuid(), deviceTime: new Date() });
check('manual check-in by student ID recorded', inn.status === 200 && inn.body.data.status === 'RECORDED', inn.raw);
const dup = await call('POST', '/attendance/scan', scanner, { sessionId, studentNo, direction: 'IN', idempotencyKey: uuid(), deviceTime: new Date() });
check('second manual check-in is a duplicate', dup.status === 200 && dup.body.data.status === 'DUPLICATE', dup.raw);
check('parent cannot mark manually', (await call('POST', '/attendance/scan', parent, { sessionId, studentNo, direction: 'IN', idempotencyKey: uuid(), deviceTime: new Date() })).status === 403);
const out = await call('POST', '/attendance/scan', scanner, { sessionId, studentNo, direction: 'OUT', idempotencyKey: uuid(), deviceTime: new Date() });
// Within MIN_STAY (2 min) a check-out is treated as an accidental double scan, by design.
check('immediate manual check-out is held back with a minimum-stay warning (not a duplicate)', out.status === 200 && out.body.data.status === 'TOO_SOON' && out.body.data.attendanceStatus === 'CHECKED_IN' && !!out.body.data.checkOutAllowedAt, out.raw);
const roster = (await call('GET', `/attendance/sessions/${sessionId}/roster`, admin)).body.data;
check('roster shows the manual check-in', roster.find((r) => r.id === sid)?.attendance?.status === 'CHECKED_IN', JSON.stringify(roster));
check('mark absent needs a reason', (await call('POST', `/attendance/sessions/${sessionId}/correct`, admin, { studentId: sid, status: 'ABSENT', reason: '' })).status === 400);
check('admin marks absent with a reason', (await call('POST', `/attendance/sessions/${sessionId}/correct`, admin, { studentId: sid, status: 'ABSENT', reason: `Left early, marked absent ${tag}` })).status === 204);
check('scanner without correct permission cannot mark absent', (await call('POST', `/attendance/sessions/${sessionId}/correct`, scanner, { studentId: sid, status: 'ABSENT', reason: 'not allowed here' })).status === 403);
const { id: teacherId, token: teacher } = await createTeacher(call, admin, `SM-${tag}`);
const substitute = (teacherId) => call('POST', `/sessions/${sessionId}/substitute`, admin, { teacherId });
const sessionPath = `/attendance/sessions/${sessionId}`;
check('teacher cannot read the roster before assignment', (await call('GET', `${sessionPath}/roster`, teacher)).status === 403);
const assignment = await substitute(teacherId);
check('admin assigns the substitute', assignment.status === 204, assignment.raw);
const teacherSessions = (await call('GET', '/attendance/sessions/active', teacher)).body.data;
check('substitute sees the covered session and no sibling session', teacherSessions.some((s) => s.id === sessionId) && !teacherSessions.some((s) => s.id === farSes.body.data.id));
check('substitute can see enrolled students', (await call('GET', `${sessionPath}/roster`, teacher)).body.data?.some((s) => s.id === sid));
check('substitute cannot see sibling roster', (await call('GET', `/attendance/sessions/${farSes.body.data.id}/roster`, teacher)).status === 403);
check('substitute cannot open sibling session', (await call('POST', `/attendance/sessions/${farSes.body.data.id}/open`, teacher)).status === 403);
check('substitute can open assigned session', (await call('POST', `${sessionPath}/open`, teacher)).status === 204);
const checkout = { sessionId, studentNo, direction: 'OUT', idempotencyKey: uuid(), deviceTime: new Date(Date.now() + 3 * 60_000) };
const synced = await call('POST', '/attendance/sync', teacher, { events: [checkout] });
check('substitute can sync an attendance update', synced.body?.data?.[0]?.result?.status === 'RECORDED', synced.raw);
check('substitute can submit attendance', (await call('POST', `${sessionPath}/close`, teacher)).status === 204);
check('admin revokes the substitution', (await substitute(null)).status === 204);
check('former substitute cannot replay a scan or view its result', (await call('POST', '/attendance/scan', teacher, checkout)).status === 403);
check('former substitute cannot reopen the session', (await call('POST', `${sessionPath}/open`, teacher)).status === 403);
check('authorized staff retain roster access', (await call('GET', `${sessionPath}/roster`, scanner)).status === 200);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
