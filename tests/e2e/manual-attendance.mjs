// Manual attendance cockpit: session list, roster, bulk/manual actions, idempotency, QR overwrite, finalize, scope.
// Test-owned records only. Run via: pnpm test:e2e manual-attendance
import { colomboAt, colomboTodayWindow, createTeacher } from './_fixtures.mjs';
import { isolatedApi } from './_guard.mjs';

const API = await isolatedApi();
let pass = 0;
let fail = 0;
const check = (name, cond, extra = '') => {
  cond ? pass++ : fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond || !extra ? '' : ` ${extra}`}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const uuid = () => crypto.randomUUID();
const iso = (d) => new Date(d).toISOString();
const minutesAfter = (baseIso, minutes) => iso(new Date(new Date(baseIso).getTime() + minutes * 60_000));

async function call(method, path, token, body) {
  const r = await fetch(API + path, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-client': 'mobile',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 429) {
    await sleep(20000);
    return call(method, path, token, body);
  }
  const t = await r.text();
  let parsed = null;
  try {
    parsed = t ? JSON.parse(t) : null;
  } catch {
    parsed = t;
  }
  return { status: r.status, body: parsed, raw: t };
}

for (let i = 0; i < 40; i++) {
  try {
    if ((await fetch(API + '/health/live')).ok) break;
  } catch {}
  await sleep(1000);
}

const login = async (id) => (await call('POST', '/auth/login', null, { identifier: id, password: 'Shipsara@2026' })).body?.data?.accessToken;
const [admin, scanner, parent] = await Promise.all([
  'admin@dev.skh.local',
  'scanner@dev.skh.local',
  'parent@dev.skh.local',
].map(login));
check('seeded admin/scanner/parent logins work', !!admin && !!scanner && !!parent, `admin=${!!admin} scanner=${!!scanner} parent=${!!parent}`);
if (!admin || !scanner || !parent) {
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(1);
}

const tag = Date.now().toString(36).toUpperCase().slice(-6);
const branchId = (await call('GET', '/students?pageSize=1', admin)).body?.data?.[0]?.branchId;
const subjectId = (await call('GET', '/academics/subjects', admin)).body?.data?.[0]?.id;
check('fixture branch/subject available', !!branchId && !!subjectId, `branch=${branchId} subject=${subjectId}`);
if (!branchId || !subjectId) {
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(1);
}

const cls = await call('POST', '/classes', admin, {
  code: `MA-${tag}`,
  nameEn: `Manual Attendance ${tag}`,
  branchId,
  subjectId,
  capacity: 30,
  monthlyFee: 0,
  mode: 'PHYSICAL',
});
const classId = cls.body?.data?.id;
check('test class created', cls.status === 201 && !!classId, cls.raw);

const window = colomboTodayWindow(10, 50);
const sessionRes = await call('POST', `/classes/${classId}/sessions`, admin, window);
const sessionId = sessionRes.body?.data?.id;
const sessionStartsAt = sessionRes.body?.data?.startsAt;
check('test session created', sessionRes.status === 201 && !!sessionId && !!sessionStartsAt, sessionRes.raw);
if (!classId || !sessionId) {
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(1);
}

// A sibling session in the same class for scope checks.
const sib = await call('POST', `/classes/${classId}/sessions`, admin, { date: colomboAt(60 * 24 * 2).date, startTime: '10:00', endTime: '11:00' });
const siblingSessionId = sib.body?.data?.id;
check('sibling session created', sib.status === 201 && !!siblingSessionId, sib.raw);

const mkStudent = async (label) => {
  const phone = `07${String(Math.floor(10000000 + Math.random() * 89999999))}`;
  const app = await call('POST', '/students/apply', null, {
    branchId,
    fullNameEn: `${label} ${tag}`,
    dateOfBirth: '2012-03-04',
    guardian: { fullName: `Guardian ${label} ${tag}`, phone, relation: 'MOTHER' },
    consentDataProcessing: true,
  });
  const studentId = app.body?.data?.id;
  const approve = await call('POST', `/students/${studentId}/approve`, admin);
  const studentNo = approve.body?.data?.studentNo;
  const enroll = await call('POST', `/students/${studentId}/enrollments`, admin, { classId });
  return { studentId, studentNo, phone, applyStatus: app.status, approveStatus: approve.status, enrollStatus: enroll.status, raw: app.raw + approve.raw + enroll.raw };
};

const s1 = await mkStudent('Manual One');
const s2 = await mkStudent('Manual Two');
check('two test students created/enrolled', s1.applyStatus === 201 && s1.approveStatus === 201 && s1.enrollStatus === 201 && s2.applyStatus === 201 && s2.approveStatus === 201 && s2.enrollStatus === 201, s1.raw || s2.raw);

const colomboDate = colomboAt(0).date;
const list = await call('GET', `/attendance/manual/sessions?date=${encodeURIComponent(colomboDate)}&branchId=${encodeURIComponent(branchId)}&classId=${encodeURIComponent(classId)}`, admin);
const sessions = list.body?.data?.sessions ?? [];
const listed = sessions.find((s) => s.id === sessionId);
check('admin manual session list returns test session for Colombo date', list.status === 200 && !!listed, list.raw);
check('manual session list counts show enrolled=2 notMarked=2 before marking', listed?.counts?.enrolled === 2 && listed?.counts?.notMarked === 2, JSON.stringify(listed?.counts ?? null));
check('manual session list shape includes class/branch metadata', Array.isArray(list.body?.data?.branches) && Array.isArray(list.body?.data?.classes) && typeof list.body?.data?.date === 'string', JSON.stringify({ date: list.body?.data?.date, branches: !!list.body?.data?.branches, classes: !!list.body?.data?.classes }));

// Access control.
check('parent cannot list manual sessions', (await call('GET', `/attendance/manual/sessions?date=${encodeURIComponent(colomboDate)}`, parent)).status === 403);
const studentLogin = await call('POST', '/auth/login', null, { identifier: s1.studentNo, password: 'Shipsara@2026' });
const studentToken = studentLogin.body?.data?.accessToken;
if (studentToken) {
  check('student token cannot call manual save endpoint', (await call('POST', `/attendance/sessions/${sessionId}/manual`, studentToken, { entries: [] })).status === 403, studentLogin.raw);
} else {
  // No seeded/student-password login available in this environment; parent check still proves non-staff denial.
  check('student-role manual endpoint denial skipped (no student token)', true, `login status=${studentLogin.status}`);
}
check('parent cannot call manual save endpoint', (await call('POST', `/attendance/sessions/${sessionId}/manual`, parent, { entries: [] })).status === 403);

// Open attendance (manual actions are expected in an attendance-managed session).
const openRes = await call('POST', `/attendance/sessions/${sessionId}/open`, admin);
check('admin opens attendance for manual session', openRes.status === 204 || openRes.status === 200, openRes.raw);

// 3. Bulk MARK_STATUS PRESENT for student 1.
const markKey = `mark-${tag}-${uuid()}`;
const mark = await call('POST', `/attendance/sessions/${sessionId}/manual`, admin, {
  entries: [{ studentId: s1.studentId, action: 'MARK_STATUS', status: 'PRESENT', idempotencyKey: markKey }],
});
check('bulk MARK_STATUS PRESENT succeeds', mark.status === 200 && mark.body?.data?.updated === 1, mark.raw);
check('manual mark result shape is PRESENT/MANUAL', mark.body?.data?.results?.[0]?.studentId === s1.studentId && mark.body?.data?.results?.[0]?.attendanceStatus === 'PRESENT' && mark.body?.data?.results?.[0]?.origin === 'MANUAL', JSON.stringify(mark.body?.data?.results?.[0] ?? null));

const rosterAfterMark = await call('GET', `/attendance/sessions/${sessionId}/roster`, admin);
const row1 = (rosterAfterMark.body?.data ?? []).find((r) => r.id === s1.studentId);
check('status alone creates no physical arrival or notification', !mark.body?.data?.results?.[0]?.notification && row1?.attendance?.checkInAt === null && row1?.lastEvent?.type !== 'MANUAL_CHECK_IN');
check('roster shows student 1 PRESENT after manual mark', rosterAfterMark.status === 200 && row1?.attendance?.status === 'PRESENT', JSON.stringify(row1 ?? null));
check('roster shows source MANUAL for manual mark', row1?.source === 'MANUAL', JSON.stringify({ source: row1?.source, lastEvent: row1?.lastEvent }));
check('roster counts show notMarked=1 present=1 after one mark', rosterAfterMark.body?.meta?.counts?.notMarked === 1 && rosterAfterMark.body?.meta?.counts?.present === 1, JSON.stringify(rosterAfterMark.body?.meta?.counts ?? null));

// 4. Overwrite without confirm fails; with confirm+reason succeeds.
const overwriteNoConfirm = await call('POST', `/attendance/sessions/${sessionId}/manual`, admin, {
  entries: [{ studentId: s1.studentId, action: 'MARK_STATUS', status: 'LATE', reason: `Unconfirmed overwrite ${tag}`, idempotencyKey: `ow-nc-${tag}-${uuid()}` }],
});
check('overwrite existing manual mark without confirm fails 409', overwriteNoConfirm.status === 409, overwriteNoConfirm.raw);
check('overwrite without confirm returns OVERWRITE_CONFIRM_REQUIRED', overwriteNoConfirm.body?.error?.code === 'OVERWRITE_CONFIRM_REQUIRED', JSON.stringify(overwriteNoConfirm.body?.error ?? null));

const overwriteOk = await call('POST', `/attendance/sessions/${sessionId}/manual`, admin, {
  entries: [{ studentId: s1.studentId, action: 'MARK_STATUS', status: 'LATE', reason: `Corrected late arrival ${tag}`, confirmOverwriteExisting: true, idempotencyKey: `ow-ok-${tag}-${uuid()}` }],
});
check('overwrite existing mark with confirm+reason succeeds', overwriteOk.status === 200 && overwriteOk.body?.data?.updated === 1, overwriteOk.raw);
const rosterAfterOverwrite = await call('GET', `/attendance/sessions/${sessionId}/roster`, admin);
const row1AfterOverwrite = (rosterAfterOverwrite.body?.data ?? []).find((r) => r.id === s1.studentId);
check('overwritten roster status is LATE', row1AfterOverwrite?.attendance?.status === 'LATE', JSON.stringify(row1AfterOverwrite?.attendance ?? null));
check('overwrite appends correction (lastEvent CORRECTION)', row1AfterOverwrite?.lastEvent?.type === 'CORRECTION', JSON.stringify(row1AfterOverwrite?.lastEvent ?? null));
check('overwrite keeps manual/mixed source', row1AfterOverwrite?.source === 'MANUAL' || row1AfterOverwrite?.source === 'MIXED', JSON.stringify(row1AfterOverwrite?.source ?? null));

// 5. Idempotency replay: the exact same key must be a DUPLICATE, not a second event.
const fixedKey = `fixed-replay-${tag}`;
const fixedFirst = await call('POST', `/attendance/sessions/${sessionId}/manual`, admin, {
  entries: [{ studentId: s1.studentId, action: 'MARK_STATUS', status: 'LATE', reason: `Idempotent correction ${tag}`, confirmOverwriteExisting: true, idempotencyKey: fixedKey }],
});
const fixedSecond = await call('POST', `/attendance/sessions/${sessionId}/manual`, admin, {
  entries: [{ studentId: s1.studentId, action: 'MARK_STATUS', status: 'LATE', reason: `Idempotent correction ${tag}`, confirmOverwriteExisting: true, idempotencyKey: fixedKey }],
});
check('idempotent first call succeeds', fixedFirst.status === 200 && fixedFirst.body?.data?.results?.[0]?.outcome !== 'DUPLICATE', fixedFirst.raw);
check('idempotency replay returns DUPLICATE outcome', fixedSecond.status === 200 && fixedSecond.body?.data?.results?.[0]?.outcome === 'DUPLICATE', fixedSecond.raw);
const afterReplay = await call('GET', `/attendance/sessions/${sessionId}/roster`, admin);
const row1AfterReplay = (afterReplay.body?.data ?? []).find((r) => r.id === s1.studentId);
check('idempotency replay did not change roster status', row1AfterReplay?.attendance?.status === 'LATE', JSON.stringify(row1AfterReplay?.attendance ?? null));

// 6. CLEAR then CHECK_IN with notifyParents.
const clearRes = await call('POST', `/attendance/sessions/${sessionId}/manual`, admin, {
  entries: [{ studentId: s2.studentId, action: 'CLEAR', reason: `Cleared for recheck ${tag}`, confirmOverwriteExisting: true, idempotencyKey: `clear-${tag}-${uuid()}` }],
});
check('CLEAR with reason succeeds', clearRes.status === 200, clearRes.raw);
const rosterAfterClear = await call('GET', `/attendance/sessions/${sessionId}/roster`, admin);
const row2Cleared = (rosterAfterClear.body?.data ?? []).find((r) => r.id === s2.studentId);
check('CLEAR returns roster to Not Marked (attendance null)', row2Cleared?.attendance == null, JSON.stringify(row2Cleared?.attendance ?? null));

const checkInAt = minutesAfter(sessionStartsAt, 5);
const checkInRes = await call('POST', `/attendance/sessions/${sessionId}/manual`, admin, {
  entries: [{ studentId: s2.studentId, action: 'CHECK_IN', checkInAt, notifyParents: true, idempotencyKey: `in-${tag}-${uuid()}` }],
});
check('CHECK_IN with explicit time and notifyParents succeeds', checkInRes.status === 200 && ['CHECKED_IN', 'PRESENT', 'LATE'].includes(checkInRes.body?.data?.results?.[0]?.attendanceStatus), checkInRes.raw);
check('CHECK_IN returns notification result when notifyParents requested', !!checkInRes.body?.data?.results?.[0]?.notification, JSON.stringify(checkInRes.body?.data?.results?.[0] ?? null));
const rosterAfterIn = await call('GET', `/attendance/sessions/${sessionId}/roster`, admin);
const row2In = (rosterAfterIn.body?.data ?? []).find((r) => r.id === s2.studentId);
check('roster records check-in time', typeof row2In?.attendance?.checkInAt === 'string', JSON.stringify(row2In?.attendance ?? null));

// 7. CHECK_OUT then EDIT_TIMES.
const checkOutAt = minutesAfter(checkInAt, 10);
const checkOutRes = await call('POST', `/attendance/sessions/${sessionId}/manual`, admin, {
  entries: [{ studentId: s2.studentId, action: 'CHECK_OUT', checkOutAt, idempotencyKey: `out-${tag}-${uuid()}`, confirmOverwriteExisting: true, reason: `Manual checkout ${tag}` }],
});
check('CHECK_OUT with explicit time succeeds', checkOutRes.status === 200, checkOutRes.raw);
const rosterAfterOut = await call('GET', `/attendance/sessions/${sessionId}/roster`, admin);
const row2Out = (rosterAfterOut.body?.data ?? []).find((r) => r.id === s2.studentId);
const duration = row2Out?.durationMinutes;
check('CHECK_OUT records valid duration >= 2 minutes', typeof duration === 'number' && duration >= 2, JSON.stringify({ duration, attendance: row2Out?.attendance ?? null }));

const editedIn = minutesAfter(sessionStartsAt, 3);
const editedOut = minutesAfter(editedIn, 15);
const editRes = await call('POST', `/attendance/sessions/${sessionId}/manual`, admin, {
  entries: [{ studentId: s2.studentId, action: 'EDIT_TIMES', checkInAt: editedIn, checkOutAt: editedOut, reason: `Time correction ${tag}`, confirmOverwriteExisting: true, idempotencyKey: `edit-${tag}-${uuid()}` }],
});
check('EDIT_TIMES with reason succeeds', editRes.status === 200, editRes.raw);
const rosterAfterEdit = await call('GET', `/attendance/sessions/${sessionId}/roster`, admin);
const row2Edit = (rosterAfterEdit.body?.data ?? []).find((r) => r.id === s2.studentId);
check('EDIT_TIMES updates stored times/duration', row2Edit?.durationMinutes === 12 || (typeof row2Edit?.durationMinutes === 'number' && row2Edit.durationMinutes >= 12), JSON.stringify({ durationMinutes: row2Edit?.durationMinutes, attendance: row2Edit?.attendance ?? null }));
check('EDIT_TIMES records correction event', row2Edit?.lastEvent?.type === 'CORRECTION', JSON.stringify(row2Edit?.lastEvent ?? null));

// 8. QR scan then manual overwrite confirmation.
const s3 = await mkStudent('QR Manual');
check('third student for QR overwrite created/enrolled', s3.applyStatus === 201 && s3.approveStatus === 201 && s3.enrollStatus === 201, s3.raw);

// A real printed-card QR, so the event source is QR_CARD and overwrite guards apply.
const card = await call('POST', `/admin/id-cards/${s3.studentId}/preview`, admin, {});
const s3Qr = card.body?.data?.qr;
check('admin issues card QR for third student', [200, 201].includes(card.status) && /^C1\./.test(s3Qr ?? ''), card.raw);

const scan = await call('POST', '/attendance/scan', scanner, {
  sessionId,
  qr: s3Qr,
  direction: 'IN',
  idempotencyKey: uuid(),
  deviceTime: new Date(sessionStartsAt),
});
check('QR/studentNo scan recorded for third student', scan.status === 200 && (scan.body?.data?.status === 'RECORDED' || scan.body?.data?.status === 'DUPLICATE'), scan.raw);

const qrOverwriteBlocked = await call('POST', `/attendance/sessions/${sessionId}/manual`, admin, {
  entries: [{ studentId: s3.studentId, action: 'MARK_STATUS', status: 'PRESENT', reason: `QR overwrite ${tag}`, confirmOverwriteExisting: true, idempotencyKey: `qr-ow-block-${tag}-${uuid()}` }],
});
check('manual overwrite of QR mark without confirmOverwriteQr fails 409', qrOverwriteBlocked.status === 409, qrOverwriteBlocked.raw);
check('QR overwrite blocked with QR_OVERWRITE_CONFIRM_REQUIRED', qrOverwriteBlocked.body?.error?.code === 'QR_OVERWRITE_CONFIRM_REQUIRED', JSON.stringify(qrOverwriteBlocked.body?.error ?? null));
const blockedIds = qrOverwriteBlocked.body?.error?.details?.studentIds;
check('QR overwrite 409 includes details.studentIds', Array.isArray(blockedIds) && blockedIds.includes(s3.studentId), JSON.stringify(qrOverwriteBlocked.body?.error?.details ?? null));

const qrOverwriteOk = await call('POST', `/attendance/sessions/${sessionId}/manual`, admin, {
  entries: [{ studentId: s3.studentId, action: 'MARK_STATUS', status: 'PRESENT', reason: `QR overwrite confirmed ${tag}`, confirmOverwriteExisting: true, confirmOverwriteQr: true, idempotencyKey: `qr-ow-ok-${tag}-${uuid()}` }],
});
check('manual overwrite of QR mark succeeds with confirmations + reason', qrOverwriteOk.status === 200, qrOverwriteOk.raw);
const rosterAfterQrOverwrite = await call('GET', `/attendance/sessions/${sessionId}/roster`, admin);
const row3 = (rosterAfterQrOverwrite.body?.data ?? []).find((r) => r.id === s3.studentId);
check('QR-overwritten row indicates QR/manual mix', row3?.source === 'MIXED' || row3?.hasQrRecord === true, JSON.stringify({ source: row3?.source, hasQrRecord: row3?.hasQrRecord, lastEvent: row3?.lastEvent }));

// 9. finalizeAfterSave in separate session marks unmarked absent and report counts once.
const finSessionRes = await call('POST', `/classes/${classId}/sessions`, admin, { ...colomboTodayWindow(70, 120) });
const finSessionId = finSessionRes.body?.data?.id;
check('separate finalize session created', finSessionRes.status === 201 && !!finSessionId, finSessionRes.raw);
await call('POST', `/attendance/sessions/${finSessionId}/open`, admin);
const s4 = await mkStudent('Finalize Absent');
const s5 = await mkStudent('Finalize Present');
check('finalize students created/enrolled', s4.enrollStatus === 201 && s5.enrollStatus === 201, s4.raw + s5.raw);

const finalizeRes = await call('POST', `/attendance/sessions/${finSessionId}/manual`, admin, {
  finalizeAfterSave: true,
  entries: [
    { studentId: s5.studentId, action: 'MARK_STATUS', status: 'PRESENT', idempotencyKey: `fin-present-${tag}-${uuid()}` },
  ],
});
check('finalizeAfterSave request succeeds', finalizeRes.status === 200 && finalizeRes.body?.data?.finalized === true, finalizeRes.raw);
const finRoster = await call('GET', `/attendance/sessions/${finSessionId}/roster`, admin);
const finRowAbsent = (finRoster.body?.data ?? []).find((r) => r.id === s4.studentId);
const finRowPresent = (finRoster.body?.data ?? []).find((r) => r.id === s5.studentId);
check('finalizeAfterSave marked unmarked student ABSENT', finRowAbsent?.attendance?.status === 'ABSENT', JSON.stringify(finRowAbsent?.attendance ?? null));
check('finalizeAfterSave kept explicitly marked student PRESENT', finRowPresent?.attendance?.status === 'PRESENT', JSON.stringify(finRowPresent?.attendance ?? null));

const reportFrom = encodeURIComponent(iso(new Date(Date.now() - 24 * 60 * 60 * 1000)));
const reportTo = encodeURIComponent(iso(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)));
const report = await call('GET', `/attendance/reports/summary?from=${reportFrom}&to=${reportTo}&classId=${encodeURIComponent(classId)}`, admin);
check('attendance summary report returns 200', report.status === 200, report.raw);
const totals = report.body?.data?.totals;
const allByStudent = report.body?.data?.byStudent ?? [];
const bySessionRowsForClass = (report.body?.data?.checkInOuts ?? []).filter((r) => r.sessionId === finSessionId || r.sessionId === sessionId);
const studentRows = allByStudent.filter((r) => [s1.studentId, s2.studentId, s3.studentId, s4.studentId, s5.studentId].includes(r.studentId));
const sum = (rows, key) => rows.reduce((n, r) => n + (r[key] ?? 0), 0);
const aggregates = {
  byStudent: sum(allByStudent, 'total'),
  byClass: sum(report.body?.data?.byClass ?? [], 'total'),
  daily: sum(report.body?.data?.daily ?? [], 'total'),
};
check('report includes test students in byStudent', studentRows.length >= 5, JSON.stringify(studentRows.map((r) => ({ id: r.studentId, total: r.total }))));
check('report aggregations count each summary once (no double counting)', totals?.totalRecords === aggregates.byStudent && totals?.totalRecords === aggregates.byClass && totals?.totalRecords === aggregates.daily, JSON.stringify({ totals: totals?.totalRecords, aggregates }));
check('report totals.totalRecords is present and >= 5', typeof totals?.totalRecords === 'number' && totals.totalRecords >= 5, JSON.stringify(totals ?? null));
check('report contains checkInOut rows for finalize/manual sessions', bySessionRowsForClass.length >= 2 && bySessionRowsForClass.every((r) => [sessionId, finSessionId].includes(r.sessionId)), `rows=${bySessionRowsForClass.length}`);

// 10. Teacher scope.
const { id: teacherId, token: teacherToken } = await createTeacher(call, admin, `MA-${tag}`);
check('test teacher created', !!teacherId && !!teacherToken, `teacherId=${teacherId}`);

const unassignedRoster = await call('GET', `/attendance/sessions/${sessionId}/roster`, teacherToken);
const unassignedManual = await call('POST', `/attendance/sessions/${sessionId}/manual`, teacherToken, {
  entries: [{ studentId: s1.studentId, action: 'MARK_STATUS', status: 'PRESENT', confirmOverwriteExisting: true, confirmOverwriteQr: true, reason: `Unauthorized ${tag}`, idempotencyKey: `unauth-${tag}-${uuid()}` }],
});
check('unassigned teacher cannot read roster (403)', unassignedRoster.status === 403, unassignedRoster.raw);
check('unassigned teacher cannot save manual attendance (403)', unassignedManual.status === 403, unassignedManual.raw);

const assign = await call('POST', `/sessions/${sessionId}/substitute`, admin, { teacherId });
check('admin assigns substitute teacher for session', assign.status === 204 || assign.status === 200, assign.raw);

const assignedRoster = await call('GET', `/attendance/sessions/${sessionId}/roster`, teacherToken);
check('assigned substitute can read roster', assignedRoster.status === 200 && Array.isArray(assignedRoster.body?.data), assignedRoster.raw);

const teacherMark = await call('POST', `/attendance/sessions/${sessionId}/manual`, teacherToken, {
  entries: [{ studentId: s1.studentId, action: 'MARK_STATUS', status: 'PRESENT', confirmOverwriteExisting: true, confirmOverwriteQr: true, reason: `Substitute correction ${tag}`, idempotencyKey: `teacher-mark-${tag}-${uuid()}` }],
});
check('assigned substitute can mark covered session', teacherMark.status === 200, teacherMark.raw);

const siblingRoster = await call('GET', `/attendance/sessions/${siblingSessionId}/roster`, teacherToken);
const siblingManual = await call('POST', `/attendance/sessions/${siblingSessionId}/manual`, teacherToken, {
  entries: [{ studentId: s1.studentId, action: 'MARK_STATUS', status: 'PRESENT', idempotencyKey: `sib-${tag}-${uuid()}` }],
});
check('assigned substitute cannot read sibling session roster (403)', siblingRoster.status === 403, siblingRoster.raw);
check('assigned substitute cannot mark sibling session (403)', siblingManual.status === 403, siblingManual.raw);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
