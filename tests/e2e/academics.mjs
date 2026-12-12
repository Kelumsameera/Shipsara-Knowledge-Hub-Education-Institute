// Academic structure & timetable E2E against running API + worker.
import { isolatedApi } from './_guard.mjs';
const API = await isolatedApi();
let pass = 0, fail = 0;
const check = (n, c, x = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`); };
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 429) { await new Promise((res) => setTimeout(res, 15000)); return call(method, path, token, body); }
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null };
}
const login = async (id) => (await call('POST', '/auth/login', null, { identifier: id, password: 'Shipsara@2026' })).body?.data?.accessToken;
for (let i = 0; i < 30; i++) { try { if ((await fetch(API + '/health/live')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 1000)); }
const admin = await login('admin@dev.skh.local'), teacher = await login('teacher@dev.skh.local'), parent = await login('parent@dev.skh.local'), manager = await login('manager@dev.skh.local');
const tag = Date.now().toString(36).toUpperCase().slice(-5);
// Each run uses its own far-future year so schedules from earlier runs never clash.
const Y = 2030 + Math.floor(Math.random() * 900);
const tuesdays = []; for (let d = new Date(Date.UTC(Y, 0, 1)); d.getUTCMonth() === 0; d = new Date(d.getTime() + 86400000)) if (d.getUTCDay() === 2) tuesdays.push(d.toISOString().slice(0, 10));

const branches = (await call('GET', '/academics/branches', admin)).body.data;
check('list branches', branches.length > 0);
const branchId = branches.find((b) => b.code === 'MAIN').id;
const subj = await call('POST', '/academics/subjects', admin, { code: `PHY${tag}`, nameEn: 'Physics', nameSi: 'භෞතික විද්‍යාව' });
check('create subject', subj.status === 201, JSON.stringify(subj.body));
check('duplicate subject code → 409', (await call('POST', '/academics/subjects', admin, { code: `PHY${tag}`, nameEn: 'x', nameSi: 'x' })).status === 409);
check('teacher cannot create subject', (await call('POST', '/academics/subjects', teacher, { code: `X${tag}`, nameEn: 'x', nameSi: 'x' })).status === 403);
check('validation error', (await call('POST', '/academics/grades', admin, { code: '', nameEn: '' })).status === 400);
const room = await call('POST', '/academics/classrooms', admin, { branchId, name: `Room ${tag}`, capacity: 25 });
check('create classroom', room.status === 201);
const teachers = (await call('GET', '/teachers', admin)).body.data;
const tId = teachers.find((t) => t.fullName === 'Sample Teacher').id;
const newT = await call('POST', '/teachers', admin, { fullName: `Teacher ${tag}`, email: `t${tag.toLowerCase()}@dev.skh.local` });
check('create teacher (invited)', newT.status === 201);

const mk = (code, teacherIds, capacity = 2) => call('POST', '/classes', admin, { code, nameEn: `Physics ${code}`, nameSi: 'භෞතික විද්‍යාව', branchId, subjectId: subj.body.data.id, capacity, monthlyFee: 300000, teacherIds });
const c1 = await mk(`P1-${tag}`, [tId]);
check('create class', c1.status === 201, JSON.stringify(c1.body));
const c1id = c1.body.data.id;
const sch = { classroomId: room.body.data.id, dayOfWeek: 2, startTime: '16:00', endTime: '18:00', validFrom: `${Y}-01-01`, validUntil: `${Y}-12-31` };
check('add weekly schedule', (await call('POST', `/classes/${c1id}/schedules`, admin, sch)).status === 201);
const c2 = await mk(`P2-${tag}`, [newT.body.data.id]);
const clash = await call('POST', `/classes/${c2.body.data.id}/schedules`, admin, { ...sch, startTime: '17:00', endTime: '19:00' });
check('classroom clash blocked', clash.status === 400 && clash.body.error.details?.[0]?.type === 'CLASSROOM', JSON.stringify(clash.body));
const c3 = await mk(`P3-${tag}`, [tId]);
const tclash = await call('POST', `/classes/${c3.body.data.id}/schedules`, admin, { ...sch, classroomId: null, startTime: '17:30', endTime: '18:30' });
check('teacher clash blocked', tclash.status === 400 && tclash.body.error.details?.[0]?.type === 'TEACHER', JSON.stringify(tclash.body));
check('back-to-back allowed', (await call('POST', `/classes/${c2.body.data.id}/schedules`, admin, { ...sch, startTime: '18:00', endTime: '19:00' })).status === 201);

const hol = await call('POST', '/academics/holidays', admin, { date: tuesdays[1], name: `Test holiday ${tag}`, branchId });
const gen = await call('POST', `/classes/${c1id}/sessions/generate`, admin, { from: `${Y}-01-01`, to: `${Y}-01-31` });
check('generate January Tuesdays minus one holiday', gen.body?.data?.created === tuesdays.length - 1, JSON.stringify(gen.body) + JSON.stringify(hol.body));
check('generation idempotent', (await call('POST', `/classes/${c1id}/sessions/generate`, admin, { from: `${Y}-01-01`, to: `${Y}-01-31` })).body?.data?.created === 0);
const sess = (await call('GET', `/sessions?from=${Y}-01-01&to=${Y}-02-01&classId=${c1id}`, admin)).body.data;
check('sessions start 16:00 Colombo = 10:30Z', sess[0]?.startsAt?.endsWith('T10:30:00.000Z'), JSON.stringify(sess[0]));

// Enrol the seeded student (parent@ is guardian) so cancellation reaches the parent.
const seeded = (await call('GET', '/students?q=SKH-2026-000001', admin)).body.data[0];
check('enrol seeded student', (await call('POST', `/students/${seeded.id}/enrollments`, admin, { classId: c1id })).status === 201);
const extra = [];
for (const index of [1, 2]) {
  const application = await call('POST', '/students/apply', null, {
    branchId, fullNameEn: `Academics Fixture ${tag} ${index}`, dateOfBirth: '2011-03-18',
    guardian: { fullName: 'Academics Fixture Guardian', phone: `07${String(crypto.getRandomValues(new Uint32Array(1))[0] % 100000000).padStart(8, '0')}`, relation: 'GUARDIAN' },
    consentDataProcessing: true,
  });
  if (application.status !== 201) throw new Error('Could not create E2E student');
  const approved = await call('POST', `/students/${application.body.data.id}/approve`, admin);
  if (approved.status !== 201) throw new Error('Could not approve E2E student');
  extra.push(application.body.data);
}
const e2 = await call('POST', `/students/${extra[0].id}/enrollments`, admin, { classId: c1id });
const e3 = await call('POST', `/students/${extra[1].id}/enrollments`, admin, { classId: c1id });
check('capacity 2 → third student waitlisted', e2.body?.data?.status === 'ACTIVE' && e3.body?.data?.status === 'WAITLISTED', JSON.stringify([e2.body, e3.body]));
const listed = async (token, q) => (await call('GET', `/students?q=${encodeURIComponent(q)}`, token)).body.data[0]?.enrollments ?? [];
const seededClass = (await listed(admin, 'SKH-2026-000001')).find((e) => e.class.id === c1id);
check('student list shows joined class and subject', seededClass?.status === 'ACTIVE' && !!seededClass.class.subject?.nameEn, JSON.stringify(seededClass));
check('student list marks waitlisted class', (await listed(admin, `Academics Fixture ${tag} 2`)).find((e) => e.class.id === c1id)?.status === 'WAITLISTED');
// Another teacher's class: the admin sees it on the student, this teacher must not.
await call('POST', `/students/${seeded.id}/enrollments`, admin, { classId: c2.body.data.id });
check('admin list shows another teacher\'s class', (await listed(admin, 'SKH-2026-000001')).some((e) => e.class.id === c2.body.data.id));
const teacherSees = await listed(teacher, 'SKH-2026-000001');
check('teacher list shows only classes they teach', teacherSees.some((e) => e.class.id === c1id) && !teacherSees.some((e) => e.class.id === c2.body.data.id), JSON.stringify(teacherSees));
await call('DELETE', `/students/${seeded.id}/enrollments/${c2.body.data.id}`, admin);
const detail = (await call('GET', `/students/${seeded.id}`, admin)).body.data.enrollments;
check('student detail includes the subject of each class', detail.length > 0 && detail.every((e) => !!e.class.subject?.nameEn), JSON.stringify(detail));
check('raise capacity promotes waitlist', (await call('PATCH', `/classes/${c1id}`, admin, { capacity: 3 })).status === 200 && (await call('GET', `/classes/${c1id}`, admin)).body.data.waitlisted === 0);
check('capacity below enrolled refused', (await call('PATCH', `/classes/${c1id}`, admin, { capacity: 1 })).status === 409);

check('cancel session', (await call('POST', `/sessions/${sess[0].id}/cancel`, admin, { reason: 'Teacher unwell' })).status === 204);
check('cancel twice refused', (await call('POST', `/sessions/${sess[0].id}/cancel`, admin, { reason: 'again' })).status === 409);
const rs = await call('POST', `/sessions/${sess[1].id}/reschedule`, admin, { date: `${Y}-01-09`, startTime: '09:00', endTime: '11:00', reason: 'Exam week' });
check('reschedule session', rs.status === 201, JSON.stringify(rs.body));
const special = await call('POST', `/classes/${c1id}/sessions`, admin, { date: `${Y}-01-09`, startTime: '10:00', endTime: '12:00', classroomId: room.body.data.id, kind: 'REVISION' });
check('special session clashing with rescheduled one blocked', special.status === 400);

const tt = await call('GET', `/students/${seeded.id}/timetable?from=${Y}-01-01&to=${Y}-02-01`, parent);
check('parent sees child timetable incl. cancelled', tt.status === 200 && tt.body.data.some((s) => s.status === 'CANCELLED'));
let got = null;
for (let i = 0; i < 40 && !got; i++) { const n = (await call('GET', '/notifications?pageSize=50', parent)).body.data; got = n.find((x) => x.event === 'CLASS_CANCELLED') && n.find((x) => x.event === 'CLASS_RESCHEDULED'); if (!got) await new Promise((r) => setTimeout(r, 500)); }
check('parent notified of cancellation + reschedule', !!got);

check('teacher sees own class', (await call('GET', `/classes/${c1id}`, teacher)).status === 200);
check('teacher blocked from other teacher class', (await call('GET', `/classes/${c2.body.data.id}`, teacher)).status === 403);
check('teacher list only own classes', (await call('GET', '/classes?pageSize=100', teacher)).body.data.every((c) => c.teachers.some((t) => t.teacher.id === tId)));
await call('POST', `/classes/${c2.body.data.id}/sessions/generate`, admin, { from: `${Y}-02-01`, to: `${Y}-02-28` });
const other = (await call('GET', `/sessions?from=${Y}-02-01&to=${Y}-03-01&classId=${c2.body.data.id}`, admin)).body.data[0];
check("teacher cannot cancel another teacher's session", (await call('POST', `/sessions/${other.id}/cancel`, teacher, { reason: 'nope' })).status === 403);
check('branch manager limited to own branch list', (await call('GET', '/academics/branches', manager)).body.data.every((b) => b.id === branchId));
check('teacher timetable', (await call('GET', `/me/teaching?from=${Y}-01-01&to=${Y}-02-01`, teacher)).body?.data?.length > 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
