// Assignments E2E: allocation, private file upload with signature check, drafts, deadlines,
// resubmission history, marking, marks hidden until publication, access control.
import { isolatedApi } from './_guard.mjs';
const API = await isolatedApi();
let pass = 0, fail = 0;
const check = (n, c, x = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`); };
const H = (token) => ({ 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) });
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...H(token) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 429) { await new Promise((res) => setTimeout(res, 15000)); return call(method, path, token, body); }
  const t = await r.text(); let b = null; try { b = t ? JSON.parse(t) : null; } catch { b = t; } return { status: r.status, body: b, headers: r.headers };
}
async function upload(path, token, bytes, name, type) {
  const fd = new FormData(); fd.append('file', new Blob([bytes], { type }), name);
  const r = await fetch(API + path, { method: 'POST', headers: H(token), body: fd });
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null };
}
const login = async (id) => (await call('POST', '/auth/login', null, { identifier: id, password: 'Shipsara@2026' })).body?.data?.accessToken;
for (let i = 0; i < 30; i++) { try { if ((await fetch(API + '/health/live')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 1000)); }
const [admin, teacher, student, parent, reception] = await Promise.all(['admin@dev.skh.local', 'teacher@dev.skh.local', 'SKH-2026-000001', 'parent@dev.skh.local', 'reception@dev.skh.local'].map(login));
const sid = (await call('GET', '/students?q=SKH-2026-000001', admin)).body.data[0].id;
const branchId = (await call('GET', '/academics/branches', admin)).body.data.find((b) => b.code === 'MAIN').id;
const subjectId = (await call('GET', '/academics/subjects', admin)).body.data[0].id;
const tId = (await call('GET', '/teachers', admin)).body.data.find((t) => t.fullName === 'Sample Teacher').id;
const tag = Date.now().toString(36).toUpperCase().slice(-5);
const cid = (await call('POST', '/classes', admin, { code: `AS-${tag}`, nameEn: `Assignment class ${tag}`, nameSi: 'පැවරුම් පන්තිය', branchId, subjectId, capacity: 30, monthlyFee: 0, teacherIds: [tId] })).body.data.id;
const other = (await call('POST', '/classes', admin, { code: `AX-${tag}`, nameEn: `Other class ${tag}`, branchId, subjectId, capacity: 30, monthlyFee: 0 })).body.data.id;
await call('POST', `/students/${sid}/enrollments`, admin, { classId: cid });
const iso = (ms) => new Date(Date.now() + ms).toISOString();
const PDF = new TextEncoder().encode('%PDF-1.4\n% fictional test file\n%%EOF');

// Teacher creates
check('student cannot create assignment', (await call('POST', '/assignments', student, { classId: cid, titleEn: 'Valid title', dueAt: iso(1e6) })).status === 403);
check('teacher cannot target a class they do not teach', (await call('POST', '/assignments', teacher, { classId: other, titleEn: 'Nope', dueAt: iso(1e6) })).status === 403);
check('individual allocation to non-member rejected', (await call('POST', '/assignments', teacher, { classId: cid, titleEn: 'Bad', dueAt: iso(1e6), studentIds: ['00000000-0000-4000-8000-000000000000'] })).status === 400);
const a1 = await call('POST', '/assignments', teacher, { classId: cid, titleEn: `Essay ${tag}`, titleSi: 'රචනය', instructions: 'Write 200 words.', dueAt: iso(3600_000), maxMarks: 20, allowResubmit: true });
check('teacher creates assignment', a1.status === 201, JSON.stringify(a1.body));
const aid = a1.body.data.id;
const past = (await call('POST', '/assignments', teacher, { classId: cid, titleEn: `Late ${tag}`, dueAt: iso(-60_000) })).body.data.id;

check('attachment with forged type refused', (await upload(`/assignments/${aid}/attachment`, teacher, new TextEncoder().encode('MZ not a pdf'), 'evil.pdf', 'application/pdf')).status === 400);
check('disallowed type refused', (await upload(`/assignments/${aid}/attachment`, teacher, new TextEncoder().encode('<script>'), 'x.html', 'text/html')).status === 400);
check('teacher attaches PDF', (await upload(`/assignments/${aid}/attachment`, teacher, PDF, 'brief.pdf', 'application/pdf')).status === 201);

// Student view
const mine = await call('GET', '/me/assignments', student);
const row = mine.body?.data?.find((x) => x.id === aid);
check('student sees assignment', !!row && row.hasAttachment === true, JSON.stringify(mine.body).slice(0, 300));
check('storage key not exposed to student', !JSON.stringify(mine.body).includes('attachmentKey') && !JSON.stringify(mine.body).includes('assignments/'));
const dl = await call('GET', `/assignments/${aid}/attachment`, student);
check('student downloads attachment privately', dl.status === 200 && /attachment/.test(dl.headers.get('content-disposition') ?? '') && dl.headers.get('cache-control')?.includes('no-store'));
check('unauthenticated download refused', (await call('GET', `/assignments/${aid}/attachment`)).status === 401);
check('parent sees child assignments', (await call('GET', `/me/assignments?studentId=${sid}`, parent)).body?.data?.some((x) => x.id === aid));
check('parent cannot submit', (await call('PUT', `/assignments/${aid}/submission`, parent, { text: 'hi' })).status === 403);

// Draft / submit
check('empty submit refused', (await call('POST', `/assignments/${aid}/submit`, student)).status === 400);
check('save draft', (await call('PUT', `/assignments/${aid}/submission`, student, { text: 'First draft' })).status === 200);
check('teacher does not see drafts', !(await call('GET', `/assignments/${aid}/submissions`, teacher)).body.data.length);
const up = await upload(`/assignments/${aid}/submission/file`, student, PDF, 'my answer.pdf', 'application/pdf');
check('student uploads file', up.status === 201 && up.body.data.fileName === 'my answer.pdf', JSON.stringify(up.body));
const s1 = await call('POST', `/assignments/${aid}/submit`, student);
check('submit v1', s1.status === 200 && s1.body.data.version === 1, JSON.stringify(s1.body));
const s2 = await call('POST', `/assignments/${aid}/submit`, student);
check('resubmission allowed → v2', s2.body?.data?.version === 2);
check('deadline passed blocks draft', (await call('PUT', `/assignments/${past}/submission`, student, { text: 'late' })).status === 409);

// Marking
const subs = await call('GET', `/assignments/${aid}/submissions`, teacher);
const subId = subs.body.data[0]?.id;
check('teacher sees submission', subs.body.data.length === 1 && subs.body.data[0].status === 'SUBMITTED');
check('reception cannot view submissions', (await call('GET', `/assignments/${aid}/submissions`, reception)).status === 403);
check('teacher downloads submission file', (await call('GET', `/submissions/${subId}/file`, teacher)).status === 200);
// Durable storage: wipe the API's upload folders (as a Render redeploy does) and download again.
if (process.env.STORAGE_DIR) {
  const { rmSync } = await import('node:fs');
  for (const d of ['assignments', 'submissions']) rmSync(`${process.env.STORAGE_DIR}/${d}`, { recursive: true, force: true });
  const after = await call('GET', `/submissions/${subId}/file`, teacher);
  check('submission file survives a wiped disk', after.status === 200, String(after.status));
  check('assignment attachment survives a wiped disk', (await call('GET', `/assignments/${aid}/attachment`, student)).status === 200);
}
check('marks above max rejected', (await call('PUT', `/submissions/${subId}/mark`, teacher, { marks: 25 })).status === 400);
check('teacher marks', (await call('PUT', `/submissions/${subId}/mark`, teacher, { marks: 17, feedback: 'Good structure.' })).status === 200);
let r = (await call('GET', '/me/assignments', student)).body.data.find((x) => x.id === aid);
check('marks hidden before publication', r.submission.marks === null && r.submission.feedback === null, JSON.stringify(r.submission));
check('marked work cannot be resubmitted', (await call('POST', `/assignments/${aid}/submit`, student)).status === 409);
const pub = await call('POST', `/assignments/${aid}/publish`, teacher);
check('publish results', pub.status === 200 && pub.body.data.published === 1, JSON.stringify(pub.body));
r = (await call('GET', '/me/assignments', student)).body.data.find((x) => x.id === aid);
check('student sees marks after publication', r.submission.marks === 17 && r.submission.feedback === 'Good structure.');

console.log(`\nAssignments E2E: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
