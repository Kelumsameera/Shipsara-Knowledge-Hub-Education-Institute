import { createRequire } from 'node:module';
// Examinations E2E: question bank, online attempt with server-enforced time, no answer leakage,
// marking, approval, publication, physical exam marks, accommodations.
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
const [admin, teacher, student, parent] = await Promise.all(['admin@dev.skh.local', 'teacher@dev.skh.local', 'SKH-2026-000001', 'parent@dev.skh.local'].map(login));
const sid = (await call('GET', '/students?q=SKH-2026-000001', admin)).body.data[0].id;
const branchId = (await call('GET', '/academics/branches', admin)).body.data.find((b) => b.code === 'MAIN').id;
const subjectId = (await call('GET', '/academics/subjects', admin)).body.data[0].id;
const tId = (await call('GET', '/teachers', admin)).body.data.find((t) => t.fullName === 'Sample Teacher').id;
const tag = Date.now().toString(36).toUpperCase().slice(-5);
const cls = await call('POST', '/classes', admin, { code: `EX-${tag}`, nameEn: `Exam class ${tag}`, nameSi: 'විභාග පන්තිය', branchId, subjectId, capacity: 30, monthlyFee: 0, teacherIds: [tId] });
const cid = cls.body.data.id;
await call('POST', `/students/${sid}/enrollments`, admin, { classId: cid });
const iso = (ms) => new Date(Date.now() + ms).toISOString();
const scheme = (await call('GET', '/grading-schemes', teacher)).body.data[0];

// Question bank
check('MCQ without answer key rejected', (await call('POST', '/question-bank', teacher, { subjectId, type: 'MCQ', promptEn: 'What is 2+2?', options: [{ key: 'A', textEn: '3' }, { key: 'B', textEn: '4' }] })).status === 400);
const q1 = await call('POST', '/question-bank', teacher, { subjectId, type: 'MCQ', topic: 'Arithmetic', difficulty: 1, promptEn: 'What is 2+2?', promptSi: '2+2 කීයද?', options: [{ key: 'A', textEn: '3' }, { key: 'B', textEn: '4' }, { key: 'C', textEn: '5' }], correctKey: 'B', marks: 2 });
const q2 = await call('POST', '/question-bank', teacher, { subjectId, type: 'ESSAY', promptEn: 'Explain $a^2+b^2=c^2$.', modelAnswer: 'Pythagoras theorem…', marks: 5 });
check('questions created', q1.status === 201 && q2.status === 201, JSON.stringify(q1.body));
check('student cannot read question bank', (await call('GET', '/question-bank', student)).status === 403);

// Online exam
const ex = await call('POST', '/exams', teacher, { titleEn: `Quiz ${tag}`, titleSi: 'ප්‍රශ්නාවලිය', type: 'QUIZ', classId: cid, startsAt: iso(-60_000), endsAt: iso(3600_000), durationMin: 30, passMarks: 3, gradingSchemeId: scheme.id, instructionsEn: 'Answer all questions.' });
check('teacher creates exam', ex.status === 201, JSON.stringify(ex.body));
const eid = ex.body.data.id;
const addq = await call('POST', `/exams/${eid}/questions`, teacher, { questionIds: [q1.body.data.id, q2.body.data.id] });
check('questions added, total 7', addq.body.data.totalMarks === 7, JSON.stringify(addq.body));
check('student cannot see exam detail', (await call('GET', `/exams/${eid}`, student)).status === 403);
check('student cannot start draft', (await call('POST', `/exams/${eid}/attempts`, student)).status === 404);
check('schedule exam', (await call('POST', `/exams/${eid}/schedule`, teacher)).status === 200);
check('cannot add questions after scheduling', (await call('POST', `/exams/${eid}/questions`, teacher, { questionIds: [q1.body.data.id] })).status === 409);
const mine = await call('GET', '/me/exams', student);
check('student sees open exam', mine.body.data.some((e) => e.id === eid && e.state === 'OPEN'), JSON.stringify(mine.body));
check('parent cannot start an attempt', (await call('POST', `/exams/${eid}/attempts`, parent)).status === 403);
const st = await call('POST', `/exams/${eid}/attempts`, student);
check('student starts attempt', st.status === 201 && st.body.data.resumed === false, JSON.stringify(st.body));
const aid = st.body.data.attemptId;
check('second start resumes same attempt', (await call('POST', `/exams/${eid}/attempts`, student)).body.data.attemptId === aid);
const at = await call('GET', `/attempts/${aid}`, student);
const raw = JSON.stringify(at.body);
check('attempt has questions + server deadline', at.status === 200 && at.body.data.questions.length === 2 && !!at.body.data.deadlineAt);
check('no answer key or model answer leaked', !raw.includes('correctKey') && !raw.includes('modelAnswer') && !raw.includes('Pythagoras theorem'), raw.slice(0, 300));
check('deadline is server-side ≤ 30 min', new Date(at.body.data.deadlineAt) - new Date(at.body.data.serverNow) <= 30 * 60_000 + 1000);
check('parent cannot open attempt', (await call('GET', `/attempts/${aid}`, parent)).status === 403);
const [eq1, eq2] = at.body.data.questions.sort((x, y) => x.marks - y.marks);
check('autosave', (await call('PUT', `/attempts/${aid}/answers`, student, { answers: [{ examQuestionId: eq1.examQuestionId, answer: 'B' }] })).status === 200);
check('recovery batch save', (await call('PUT', `/attempts/${aid}/answers`, student, { answers: [{ examQuestionId: eq1.examQuestionId, answer: 'B' }, { examQuestionId: eq2.examQuestionId, answer: 'c is the hypotenuse' }] })).body.data.saved === 2);
check('unknown question rejected', (await call('PUT', `/attempts/${aid}/answers`, student, { answers: [{ examQuestionId: q1.body.data.id, answer: 'A' }] })).status === 400);
const sub = await call('POST', `/attempts/${aid}/submit`, student);
check('submit hides score', sub.status === 200 && !('autoScore' in sub.body.data), JSON.stringify(sub.body));
check('save after submit refused', (await call('PUT', `/attempts/${aid}/answers`, student, { answers: [{ examQuestionId: eq1.examQuestionId, answer: 'A' }] })).status === 409);
check('attempt limit enforced', (await call('POST', `/exams/${eid}/attempts`, student)).body?.error?.code === 'NO_ATTEMPTS_LEFT');
check('review blocked before publication', (await call('GET', `/attempts/${aid}/review`, student)).status === 403);
check('no unpublished results to student', !(await call('GET', `/students/${sid}/results`, student)).body.data.some((r) => r.examinationId === eid));

// Marking & publication
check('results blocked while exam window is open', (await call('POST', `/exams/${eid}/compute`, teacher)).body?.error?.code === 'EXAM_STILL_OPEN');
// Advance only this fixture's closing time after submission, without a wall-clock wait.
const target = new URL(process.env.DATABASE_URL);
if (target.hostname !== '127.0.0.1' && target.hostname !== 'localhost') throw new Error('Local fixture required');
if (target.pathname !== '/skh_test_' + process.env.SKH_E2E_MARKER) throw new Error('Unexpected test database');
const { PrismaClient } = createRequire(new URL('../../packages/database/package.json', import.meta.url))('@prisma/client');
const db = new PrismaClient({ datasourceUrl: target.href });
try {
  await db.examination.update({ where: { id: eid }, data: { endsAt: new Date() } });
} finally {
  await db.$disconnect();
}
check('compute refused with unmarked essay', (await call('POST', `/exams/${eid}/compute`, teacher)).body?.error?.code === 'UNMARKED_ANSWERS');
const mk = await call('GET', `/exams/${eid}/marking`, teacher);
const essay = mk.body.data[0].answers.find((x) => x.type === 'ESSAY');
check('marking queue shows essay pending', mk.body.data[0].pending === 1 && mk.body.data[0].autoScore === 2, JSON.stringify(mk.body.data[0]));
check('over-max mark rejected', (await call('PUT', `/answers/${essay.id}/mark`, teacher, { awardedMarks: 6 })).status === 400);
check('student cannot mark', (await call('PUT', `/answers/${essay.id}/mark`, student, { awardedMarks: 5 })).status === 403);
check('teacher marks essay', (await call('PUT', `/answers/${essay.id}/mark`, teacher, { awardedMarks: 4, feedback: 'Good, add a diagram.' })).status === 200);
check('compute results', (await call('POST', `/exams/${eid}/compute`, teacher)).body.data?.students === 1);
check('publish blocked without approval', (await call('POST', `/exams/${eid}/publish`, admin)).body?.error?.code === 'NOT_APPROVED');
check('teacher cannot approve', (await call('POST', `/exams/${eid}/approve`, teacher)).status === 403);
check('admin approves', (await call('POST', `/exams/${eid}/approve`, admin)).status === 200);
const pub = await call('POST', `/exams/${eid}/publish`, admin);
check('admin publishes', pub.status === 200 && pub.body.data.published === 1, JSON.stringify(pub.body));
const res = (await call('GET', `/students/${sid}/results`, student)).body.data.find((r) => r.examinationId === eid);
check('student sees published result with grade', res?.marks === 6 && res.totalMarks === 7 && res.grade === 'A' && res.passed === true, JSON.stringify(res));
const rv = await call('GET', `/attempts/${aid}/review`, student);
check('review shows key after publication', rv.status === 200 && rv.body.data.find((x) => x.type === 'MCQ').correctKey === 'B');
check('parent sees child results', (await call('GET', `/students/${sid}/results`, parent)).body.data.some((r) => r.examinationId === eid));
check('marks frozen after publication', (await call('PUT', `/answers/${essay.id}/mark`, teacher, { awardedMarks: 5 })).status === 409);

// Accommodation: extra time extends the server deadline
const ex4 = await call('POST', '/exams', teacher, { titleEn: `Timed ${tag}`, classId: cid, startsAt: iso(-60_000), endsAt: iso(3600_000), durationMin: 10 });
await call('POST', `/exams/${ex4.body.data.id}/questions`, teacher, { questionIds: [q1.body.data.id] });
await call('PUT', `/exams/${ex4.body.data.id}/accommodations`, teacher, { studentId: sid, extraMinutes: 15, reason: 'Approved accommodation' });
await call('POST', `/exams/${ex4.body.data.id}/schedule`, teacher);
const a4 = await call('POST', `/exams/${ex4.body.data.id}/attempts`, student);
const d4 = await call('GET', `/attempts/${a4.body.data.attemptId}`, student);
const mins = (new Date(d4.body.data.deadlineAt) - new Date(d4.body.data.serverNow)) / 60_000;
check('accommodation gives 25 minutes', mins > 24.5 && mins <= 25.1, String(mins));

// Closed exam window
const ex5 = await call('POST', '/exams', teacher, { titleEn: `Closed ${tag}`, classId: cid, startsAt: iso(-7200_000), endsAt: iso(-3600_000), durationMin: 10 });
await call('POST', `/exams/${ex5.body.data.id}/questions`, teacher, { questionIds: [q1.body.data.id] });
await call('POST', `/exams/${ex5.body.data.id}/schedule`, teacher);
check('closed exam cannot be started', (await call('POST', `/exams/${ex5.body.data.id}/attempts`, student)).body?.error?.code === 'EXAM_CLOSED');

// Server-enforced end: window closes in 3 s → saves refused once deadline + grace pass
const ex6 = await call('POST', '/exams', teacher, { titleEn: `Short ${tag}`, classId: cid, startsAt: iso(-60_000), endsAt: iso(3_000), durationMin: 10 });
await call('POST', `/exams/${ex6.body.data.id}/questions`, teacher, { questionIds: [q1.body.data.id] });
await call('POST', `/exams/${ex6.body.data.id}/schedule`, teacher);
const a6 = await call('POST', `/exams/${ex6.body.data.id}/attempts`, student);
const a6q = (await call('GET', `/attempts/${a6.body.data.attemptId}`, student)).body.data.questions[0].examQuestionId;
await new Promise((r) => setTimeout(r, 34_000));
check('late save refused (TIME_UP)', (await call('PUT', `/attempts/${a6.body.data.attemptId}/answers`, student, { answers: [{ examQuestionId: a6q, answer: 'B' }] })).body?.error?.code === 'TIME_UP');
check('expired attempt auto-submitted', !!(await call('GET', `/attempts/${a6.body.data.attemptId}`, student)).body.data.submittedAt);

// Physical exam: marks entry
const px = await call('POST', '/exams', teacher, { titleEn: `Term test ${tag}`, type: 'TERM_TEST', isOnline: false, classId: cid, gradingSchemeId: scheme.id });
check('physical exam created', px.status === 201);
check('marks above total refused', (await call('PUT', `/exams/${px.body.data.id}/results`, teacher, { totalMarks: 100, rows: [{ studentId: sid, marks: 101 }] })).status === 400);
const other = (await call('GET', '/students?pageSize=50', admin)).body.data.find((s) => s.id !== sid);
if (other) check('non-enrolled student refused', (await call('PUT', `/exams/${px.body.data.id}/results`, teacher, { totalMarks: 100, rows: [{ studentId: other.id, marks: 50 }] })).status === 400);
check('enter physical marks', (await call('PUT', `/exams/${px.body.data.id}/results`, teacher, { totalMarks: 100, rows: [{ studentId: sid, marks: 58, teacherComment: 'Keep practising algebra.' }] })).status === 200);
check('send for review', (await call('POST', `/exams/${px.body.data.id}/compute`, teacher)).status === 200);
await call('POST', `/exams/${px.body.data.id}/approve`, admin);
await call('POST', `/exams/${px.body.data.id}/publish`, admin);
const pr = (await call('GET', `/students/${sid}/results`, parent)).body.data.find((r) => r.examinationId === px.body.data.id);
check('physical result published with grade C', pr?.grade === 'C' && pr.teacherComment === 'Keep practising algebra.', JSON.stringify(pr));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
