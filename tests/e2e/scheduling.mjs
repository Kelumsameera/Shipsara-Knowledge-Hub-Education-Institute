// Class scheduling workflow: class without/with weekly times, conflicts, generation (idempotent, holidays,
// concurrent), slot edit/end with future-session choices, one-off sessions, and visibility in timetable,
// scanner, student/parent and teacher views. Test-owned classes, classroom, holiday and student only.
// Slots start tomorrow so slots ended by earlier runs (validUntil = today) never clash with this run.
import { colomboAt, createTeacher } from './_fixtures.mjs';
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
const [admin, teacher, parent, scanner] = await Promise.all(['admin@dev.skh.local', 'teacher@dev.skh.local', 'parent@dev.skh.local', 'scanner@dev.skh.local'].map(login));
const tag = Date.now().toString(36).toUpperCase().slice(-5);
const addDays = (s, n) => { const d = new Date(`${s}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dow = (s) => new Date(`${s}T12:00:00Z`).getUTCDay();
const today = colomboAt(0).date, tomorrow = addDays(today, 1);
const branchId = (await call('GET', '/students?pageSize=1', admin)).body.data[0].branchId;
const subjectId = (await call('GET', '/academics/subjects', admin)).body.data[0].id;
const teacherId = (await call('GET', '/auth/me', teacher)).body.data?.teacherId ?? null;
// Unusual hour so the seeded teacher's real timetable is never involved; minute varies per run.
const min = String(Number.parseInt(tag, 36) % 50).padStart(2, '0');
const slotA = { startTime: `02:${min}`, endTime: `03:${min}` };
const room = await call('POST', '/academics/classrooms', admin, { branchId, name: `SCH-Room-${tag}`, capacity: 30 });
check('test classroom created', room.status === 201, room.raw);
// Test-owned weekly times are always ended on exit (even after a crash) so later runs never clash with them.
const created = [];
async function cleanup() { for (const id of created) await call('POST', `/schedules/${id}/end`, admin, { future: 'remove' }).catch(() => {}); created.length = 0; }
const crashed = async (e) => { console.log(`FAIL  crashed: ${e?.message ?? e}`); fail++; await cleanup(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(1); };
process.on('uncaughtException', crashed); process.on('unhandledRejection', crashed);
const mk = (code, withTeacher = true) => call('POST', '/classes', admin, { code, nameEn: `Sched ${code}`, branchId, subjectId, capacity: 30, monthlyFee: 0, mode: 'PHYSICAL', teacherIds: withTeacher && teacherId ? [teacherId] : [] });

// 1. Class without a schedule is reported, never given invented times.
const bare = (await mk(`SC0-${tag}`, false)).body.data;
let st = (await call('GET', '/scheduling/status', admin)).body.data.find((c) => c.id === bare.id);
check('class without weekly times reported as NO_SCHEDULE', st?.state === 'NO_SCHEDULE' && st.upcomingSessions === 0, JSON.stringify(st));
check('bulk generation leaves it without sessions', (await call('POST', '/scheduling/generate-missing', admin)).status === 200 &&
  (await call('GET', '/scheduling/status', admin)).body.data.find((c) => c.id === bare.id)?.upcomingSessions === 0);

// 2. Two weekly times; adding generates the next 21 days immediately.
const A = (await mk(`SCA-${tag}`)).body.data;
const d1 = dow(addDays(today, 3)), d2 = dow(addDays(today, 5));
const s1 = await call('POST', `/classes/${A.id}/schedules`, admin, { dayOfWeek: d1, ...slotA, classroomId: room.body.data.id, validFrom: tomorrow });
if (s1.body?.data?.schedule) created.push(s1.body.data.schedule.id);
check('first weekly time added and sessions generated', s1.status === 201 && s1.body.data.generated.created >= 3, s1.raw);
const s2 = await call('POST', `/classes/${A.id}/schedules`, admin, { dayOfWeek: d2, startTime: '04:00', endTime: '05:00', validFrom: tomorrow, generate: false });
if (s2.body?.data?.schedule) created.push(s2.body.data.schedule.id);
check('second weekly time added without generation when asked', s2.status === 201 && s2.body.data.generated === null, s2.raw);
check('end before start rejected', (await call('POST', `/classes/${A.id}/schedules`, admin, { dayOfWeek: 1, startTime: '10:00', endTime: '09:00', validFrom: tomorrow })).status === 400);

// 3. Conflicts: same classroom, same teacher.
const B = (await mk(`SCB-${tag}`, false)).body.data;
const rc = await call('POST', `/classes/${B.id}/schedules`, admin, { dayOfWeek: d1, ...slotA, classroomId: room.body.data.id, validFrom: tomorrow });
if (rc.body?.data?.schedule) created.push(rc.body.data.schedule.id);
check('classroom clash blocked with type and class code', rc.status === 400 && rc.body.error.code === 'SCHEDULE_CONFLICT' && rc.body.error.details?.some?.((c) => c.type === 'CLASSROOM' && c.classCode === A.code), rc.raw);
if (teacherId) {
  const C = (await mk(`SCC-${tag}`)).body.data;
  const tc = await call('POST', `/classes/${C.id}/schedules`, admin, { dayOfWeek: d1, ...slotA, validFrom: tomorrow });
  check('teacher clash blocked', tc.status === 400 && tc.body.error.details?.some?.((c) => c.type === 'TEACHER'), tc.raw);
  check('force cannot override a teacher clash', (await call('POST', `/classes/${C.id}/schedules`, admin, { dayOfWeek: d1, ...slotA, validFrom: tomorrow, force: true })).status === 400);
}

// 4. Generation: counts, idempotent, concurrent, holidays.
const from = tomorrow, to = addDays(today, 40);
const g1 = (await call('POST', `/classes/${A.id}/sessions/generate`, admin, { from, to })).body.data;
check('manual generation reports created/duplicates', g1.created > 0 && g1.duplicates > 0 && g1.schedules === 2, JSON.stringify(g1));
const [ga, gb] = await Promise.all([1, 2].map(() => call('POST', `/classes/${A.id}/sessions/generate`, admin, { from, to })));
check('repeated and concurrent generation create nothing new', ga.body.data.created === 0 && gb.body.data.created === 0, ga.raw + gb.raw);
const holDate = (() => { for (let i = 41; i < 48; i++) if (dow(addDays(today, i)) === d1) return addDays(today, i); })();
const hol = await call('POST', '/academics/holidays', admin, { date: holDate, name: `SCH holiday ${tag}`, branchId });
const g2 = (await call('POST', `/classes/${A.id}/sessions/generate`, admin, { from: addDays(today, 41), to: addDays(today, 47), scheduleId: s1.body.data.schedule.id })).body.data;
// 409 = a holiday already exists on that date (fine: generation must still skip it).
check('holiday skipped and counted', [201, 409].includes(hol.status) && g2.created === 0 && g2.skippedHolidays === 1, JSON.stringify(g2) + hol.raw);
check('range over 6 months refused', (await call('POST', `/classes/${A.id}/sessions/generate`, admin, { from, to: addDays(today, 400) })).body?.error?.code === 'RANGE_TOO_LARGE');
check('teacher cannot generate', (await call('POST', `/classes/${A.id}/sessions/generate`, teacher, { from, to })).status === 403);
if (hol.status === 201) await call('DELETE', `/academics/holidays/${hol.body.data.id}`, admin);

// 5. Visibility: timetable, student/parent, teacher, scanner.
const ses = (await call('GET', `/sessions?classId=${A.id}&from=${from}T00:00:00%2B05:30&to=${to}T23:59:00%2B05:30`, admin)).body.data;
check('sessions on the admin timetable', ses.length >= g1.created && ses.every((s) => s.class.id === A.id));
const app = await call('POST', '/students/apply', null, { branchId, fullNameEn: `Sched Student ${tag}`, dateOfBirth: '2012-03-03', guardian: { fullName: 'Sched Parent', phone: `07${Math.floor(10000000 + Math.random() * 89999999)}`, relation: 'FATHER' }, consentDataProcessing: true });
const sid = app.body.data.id; await call('POST', `/students/${sid}/approve`, admin); await call('POST', `/students/${sid}/enrollments`, admin, { classId: A.id });
const stt = await call('GET', `/students/${sid}/timetable?from=${from}T00:00:00%2B05:30&to=${to}T23:59:00%2B05:30`, admin);
check('same sessions on the student timetable', stt.status === 200 && stt.body.data.length === ses.length, `${stt.body?.data?.length} vs ${ses.length}`);
check('unrelated parent cannot read this student timetable', [403, 404].includes((await call('GET', `/students/${sid}/timetable?from=${from}&to=${to}`, parent)).status));
if (teacherId) {
  const mine = await call('GET', `/me/teaching?from=${from}T00:00:00%2B05:30&to=${to}T23:59:00%2B05:30`, teacher);
  check('assigned teacher sees the sessions', mine.status === 200 && JSON.stringify(mine.body.data).includes(A.code), mine.raw.slice(0, 200));
}

// 6. One-off sessions.
// On class B (no teacher, no classroom) so sessions left by earlier runs can never clash with it.
const ex = await call('POST', `/classes/${B.id}/sessions`, admin, { date: today, startTime: '23:00', endTime: '23:30', kind: 'MAKEUP', note: `Makeup ${tag}`, notify: false });
const exOk = ex.status === 201 && ex.body.data.kind === 'MAKEUP' && ex.body.data.note === `Makeup ${tag}`;
check('makeup session added with type and note', exOk, ex.raw);
check('one-off session for today is on the scanner', exOk && (await call('GET', '/attendance/sessions/active', scanner)).body.data.some((s) => s.id === ex.body.data.id));
check('past one-off session refused', (await call('POST', `/classes/${A.id}/sessions`, admin, { date: addDays(today, -1), startTime: '10:00', endTime: '11:00' })).body?.error?.code === 'SESSION_IN_PAST');
check('unknown session type rejected', (await call('POST', `/classes/${A.id}/sessions`, admin, { date: tomorrow, startTime: '10:00', endTime: '11:00', kind: 'PARTY' })).status === 400);
// Teachers may add one-off sessions only to classes they teach (object-level check).
check('teacher cannot add sessions to a class they do not teach', (await call('POST', `/classes/${B.id}/sessions`, teacher, { date: tomorrow, startTime: '10:00', endTime: '11:00' })).status === 403);

// 7. Edit a weekly time: future untouched sessions move; history is preserved.
const id1 = s1.body.data.schedule.id;
const before = ses.filter((s) => s.scheduleId === id1);
const ed = await call('PATCH', `/schedules/${id1}`, admin, { dayOfWeek: d1, startTime: `05:${min}`, endTime: `06:${min}`, classroomId: room.body.data.id, validFrom: tomorrow, future: 'update' });
check('weekly time edited; future sessions replaced', ed.status === 200 && ed.body.data.removed === before.length && ed.body.data.generated.created > 0, ed.raw.slice(0, 300));
const after = (await call('GET', `/sessions?classId=${A.id}&from=${from}T00:00:00%2B05:30&to=${to}T23:59:00%2B05:30`, admin)).body.data.filter((s) => s.scheduleId === id1);
const utcHm = (h, m) => { const t = (h * 60 + m - 330 + 1440) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
check('moved sessions use the new time (Colombo 05:MM = UTC 23:MM+30 previous day)', after.length > 0 && after.every((s) => new Date(s.startsAt).toISOString().slice(11, 16) === utcHm(5, Number(min))), JSON.stringify(after.map((s) => s.startsAt)));
const ek = await call('PATCH', `/schedules/${id1}`, admin, { dayOfWeek: d1, startTime: `05:${min}`, endTime: `06:30`, classroomId: room.body.data.id, validFrom: tomorrow, future: 'keep' });
check('edit with "keep" leaves sessions as they are', ek.status === 200 && ek.body.data.removed === 0 && ek.body.data.generated === null, ek.raw.slice(0, 200));

// 8. End a weekly time: cancel future sessions with reason (families notified via outbox) vs keep.
check('cancel needs a reason', (await call('POST', `/schedules/${id1}/end`, admin, { future: 'cancel' })).body?.error?.code === 'REASON_REQUIRED');
const end1 = await call('POST', `/schedules/${id1}/end`, admin, { future: 'cancel', reason: `Teacher leaving ${tag}` });
check('ending with cancel cancels future sessions', end1.status === 200 && end1.body.data.affected === after.length, end1.raw);
const cancelled = (await call('GET', `/sessions?classId=${A.id}&from=${from}T00:00:00%2B05:30&to=${to}T23:59:00%2B05:30`, admin)).body.data.filter((s) => s.scheduleId === id1);
check('cancelled sessions kept (history) with reason', cancelled.length === after.length && cancelled.every((s) => s.status === 'CANCELLED' && s.cancelReason === `Teacher leaving ${tag}`));
const id2 = s2.body.data.schedule.id;
await call('POST', `/classes/${A.id}/sessions/generate`, admin, { from, to, scheduleId: id2 });
const keep = await call('POST', `/schedules/${id2}/end`, admin, { future: 'keep' });
check('ending with keep leaves sessions on the timetable', keep.status === 200 && keep.body.data.affected === 0 &&
  (await call('GET', `/sessions?classId=${A.id}&from=${from}T00:00:00%2B05:30&to=${to}T23:59:00%2B05:30`, admin)).body.data.some((s) => s.scheduleId === id2 && s.status === 'SCHEDULED'));
st = (await call('GET', '/scheduling/status', admin)).body.data.find((c) => c.id === A.id);
check('status shows the schedule ended', st?.state === 'SCHEDULE_ENDED', JSON.stringify(st));
check('teacher cannot end weekly times', (await call('POST', `/schedules/${id2}/end`, teacher, { future: 'remove' })).status === 403);

// 9. Pause / resume a weekly time: no generation while paused, explicit future choice, regenerate on resume.
const P = (await mk(`SCP-${tag}`)).body.data;
const sp = await call('POST', `/classes/${P.id}/schedules`, admin, { dayOfWeek: d1, startTime: `07:${min}`, endTime: `08:${min}`, classroomId: room.body.data.id, validFrom: tomorrow });
if (sp.body?.data?.schedule) created.push(sp.body.data.schedule.id);
const pid = sp.body?.data?.schedule?.id;
const pSessions = async () => (await call('GET', `/sessions?classId=${P.id}&from=${from}T00:00:00%2B05:30&to=${to}T23:59:00%2B05:30`, admin)).body.data;
const initial = (await pSessions()).length;
// The seeded parent's child joins P, so pause/resume must reach that parent.
const kids = (await call('GET', '/me/children', parent)).body?.data ?? [];
if (kids[0]) await call('POST', `/students/${kids[0].id}/enrollments`, admin, { classId: P.id });
const waitFor = async (token, event, since) => { for (let i = 0; i < 60; i++) { const n = (await call('GET', '/notifications?pageSize=50', token)).body?.data ?? []; const hit = n.find((x) => x.event === event && new Date(x.createdAt) >= since); if (hit) return hit; await sleep(500); } return null; };
const t0 = new Date(Date.now() - 1000);
check('pausable weekly time added with sessions', sp.status === 201 && initial > 0, sp.raw);
check('pause needs a reason', (await call('POST', `/schedules/${pid}/pause`, admin, { future: 'remove' })).status === 400);
check('teacher cannot pause weekly times', (await call('POST', `/schedules/${pid}/pause`, teacher, { future: 'remove', reason: 'Not allowed' })).status === 403);
const pr = await call('POST', `/schedules/${pid}/pause`, admin, { future: 'remove', reason: `Exam break ${tag}` });
check('pause with remove clears future sessions', pr.status === 200 && pr.body.data.affected === initial && (await pSessions()).length === 0, pr.raw);
if (kids[0]) { const n = await waitFor(parent, 'CLASS_PAUSED', t0); check('parent told the classes are paused, with the reason', !!n && JSON.stringify(n).includes(`Exam break ${tag}`), JSON.stringify(n)); }
check('pausing twice refused', (await call('POST', `/schedules/${pid}/pause`, admin, { future: 'keep', reason: 'Again' })).body?.error?.code === 'ALREADY_PAUSED');
const gp = (await call('POST', `/classes/${P.id}/sessions/generate`, admin, { from, to })).body.data;
check('paused weekly time generates nothing', gp?.created === 0 && (await pSessions()).length === 0, JSON.stringify(gp));
st = (await call('GET', '/scheduling/status', admin)).body.data.find((c) => c.id === P.id);
check('status shows the class paused', st?.state === 'PAUSED' && st.pausedSchedules === 1 && st.activeSchedules === 0, JSON.stringify(st));
check('teacher cannot resume weekly times', (await call('POST', `/schedules/${pid}/resume`, teacher)).status === 403);
const rs = await call('POST', `/schedules/${pid}/resume`, admin);
check('resume regenerates upcoming sessions', rs.status === 200 && rs.body.data.created > 0 && (await pSessions()).length === rs.body.data.created, rs.raw);
if (kids[0]) check('parent told the classes restart', !!(await waitFor(parent, 'CLASS_RESUMED', t0)));
check('resuming an active weekly time refused', (await call('POST', `/schedules/${pid}/resume`, admin)).body?.error?.code === 'NOT_PAUSED');
const pc = await call('POST', `/schedules/${pid}/pause`, admin, { future: 'cancel', reason: `Teacher away ${tag}` });
const afterCancel = await pSessions();
check('pause with cancel keeps sessions as cancelled with reason', pc.status === 200 && pc.body.data.affected > 0 && afterCancel.length > 0 &&
  afterCancel.every((s) => s.status === 'CANCELLED' && s.cancelReason === `Teacher away ${tag}`), pc.raw);
check('pause audited', (await call('GET', `/admin/audit?q=${pid}&action=schedule.paused&pageSize=20`, admin)).body?.data?.filter?.((e) => e.action === 'schedule.paused').length === 2);

// 10. Timetable filters: classroom and teacher narrow the list; range is capped.
const win = `from=${from}T00:00:00%2B05:30&to=${to}T23:59:00%2B05:30`;
const byRoom = (await call('GET', `/sessions?${win}&classroomId=${room.body.data.id}`, admin)).body.data;
check('classroom filter returns only that room', byRoom.length > 0 && byRoom.every((s) => s.classroomId === room.body.data.id) && byRoom.some((s) => s.class.id === P.id), JSON.stringify(byRoom.slice(0, 2)));
if (teacherId) {
  const byTeacher = (await call('GET', `/sessions?${win}&teacherId=${teacherId}`, admin)).body.data;
  check('teacher filter returns only that teacher\'s classes', byTeacher.some((s) => s.class.id === P.id) && !byTeacher.some((s) => s.class.id === B.id) &&
    byTeacher.every((s) => s.substituteTeacherId === teacherId || s.class.teachers.some((t) => t.teacher.id === teacherId)));
}
// Substitute teachers see the sessions they cover (class B has no assigned teacher).
if (exOk) {
  // Own teacher: other suites may leave the seeded one teaching at this hour, which the API rightly refuses.
  const cover = await createTeacher(call, admin, `S${tag}`);
  const sub = await call('POST', `/sessions/${ex.body.data.id}/substitute`, admin, { teacherId: cover.id });
  const theirs = (await call('GET', `/sessions?from=${today}T00:00:00%2B05:30&to=${today}T23:59:00%2B05:30`, cover.token)).body.data ?? [];
  const row = theirs.find((s) => s.id === ex.body.data.id);
  check('substitute teacher sees the covered session on the timetable', sub.status === 204 && !!row, sub.raw);
  check('covered session names the substitute', row?.substituteTeacher?.id === cover.id, JSON.stringify(row?.substituteTeacher));
}
check('student timetable range over 62 days refused', (await call('GET', `/students/${sid}/timetable?from=${from}&to=${addDays(today, 70)}`, admin)).body?.error?.code === 'RANGE_TOO_LARGE');
check('timetable range over 62 days refused', (await call('GET', `/sessions?from=${from}&to=${addDays(today, 70)}`, admin)).body?.error?.code === 'RANGE_TOO_LARGE');
await cleanup();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
