// Workflow A + B with notifications: approval → invitation → parent account → enrolment → check-in/out → parent alerts.
// Requires running API and worker; WORKER_LOG points at the worker's stdout (dev adapters print messages there).
import { readFileSync } from 'fs';
import { workerLog, colomboAt, colomboTodayWindow, inviteTokenFor } from './_fixtures.mjs';
import { isolatedApi } from './_guard.mjs';
const API = await isolatedApi();
const LOG = workerLog();
let pass = 0, fail = 0;
const check = (n, c, x = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`); };
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 429) { await new Promise((res) => setTimeout(res, 15000)); return call(method, path, token, body); }
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const login = async (id, pw = 'Shipsara@2026') => (await call('POST', '/auth/login', null, { identifier: id, password: pw })).body?.data?.accessToken;
async function waitFor(fn, ms = 20000) { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await sleep(500); } return null; }

const admin = await login('admin@dev.skh.local'), scanner = await login('scanner@dev.skh.local');
const branchId = (await call('GET', '/students?pageSize=1', admin)).body.data[0].branchId;
// Test-owned class + session running right now (no teacher, so no clash with the seeded timetable).
const tag = Date.now().toString(36).toUpperCase().slice(-5);
const subjectId = (await call('GET', '/academics/subjects', admin)).body.data[0].id;
const ncls = await call('POST', '/classes', admin, { code: `NT-${tag}`, nameEn: `Notify Class ${tag}`, nameSi: 'දැනුම්දීම් පන්තිය', branchId, subjectId, capacity: 30, monthlyFee: 0, mode: 'PHYSICAL' });
if (ncls.status !== 201) { console.error('class create failed', JSON.stringify(ncls.body)); process.exit(1); }
const nses = await call('POST', `/classes/${ncls.body.data.id}/sessions`, admin, { ...colomboTodayWindow(40, 80), notify: false });
if (nses.status !== 201) { console.error('session create failed', JSON.stringify(nses.body)); process.exit(1); }
const session = (await call('GET', '/attendance/sessions/active', scanner)).body.data.find((x) => x.id === nses.body.data.id);
if (!session) { console.error('test session not reported active'); process.exit(1); }
const phoneLocal = `07${Math.floor(10000000 + Math.random() * 89999999)}`;
const phone = '+94' + phoneLocal.slice(1);

const studentEmail = `notification-student-${tag.toLowerCase()}@example.test`;
const app = await call('POST', '/students/apply', null, { branchId, email: studentEmail, fullNameEn: `Notify Test ${Date.now()}`, fullNameSi: 'පරීක්ෂණ සිසුවා', dateOfBirth: '2012-01-01',
  guardian: { fullName: 'Notify Parent', phone: phoneLocal, relation: 'FATHER' }, consentDataProcessing: true });
const sid = app.body.data.id;
const appr = await call('POST', `/students/${sid}/approve`, admin);
check('approved', appr.status === 201);
const studentInvite = await inviteTokenFor(studentEmail);
if (!studentInvite) throw new Error('Student invitation was not recorded by the test adapter');
const studentAccount = await call('POST', '/auth/invitation/accept', null, { token: studentInvite, password: `Student1-${crypto.randomUUID()}` });
const student = studentAccount.body?.data?.accessToken;
if (!student) throw new Error(`Student invitation acceptance failed (${studentAccount.status})`);
check('student uses English', (await call('POST', '/auth/locale', student, { locale: 'en' })).status === 204);
const pushToken = `ExpoPushToken[isolated-${crypto.randomUUID()}]`;
check('student registers a test device', (await call('POST', '/notifications/devices', student, { pushToken, platform: 'android' })).status === 201);

// Invitation delivered via (dev) SMS — extract the parent link for this phone from the worker log.
const link = await waitFor(() => {
  const lines = readFileSync(LOG, 'utf8').split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes('[DEV SMS') && lines[i].includes(phone) && lines[i].includes('දෙමාපිය')) return lines[i + 1].match(/token=([\w-]+)/)?.[1];
  }
  return null;
});
check('parent invitation sent by SMS adapter (Sinhala)', !!link);
const inviteSms = (await call('GET', '/notifications/deliveries?channel=SMS&pageSize=100', admin)).body.data.filter((x) => x.target === phone);
check('approval sends one invitation SMS to the shared family phone', inviteSms.length === 1 && inviteSms[0].notification.event === 'INVITE_FAMILY', JSON.stringify(inviteSms));
const insp = await call('GET', `/auth/invitation/${link}`);
check('invitation inspect', insp.status === 200, JSON.stringify(insp.body));
check('weak password rejected', (await call('POST', '/auth/invitation/accept', null, { token: link, password: 'short' })).status === 400);
const acc = await call('POST', '/auth/invitation/accept', null, { token: link, password: 'ParentPass123' });
check('invitation accepted → logged in', acc.status === 200 && !!acc.body.data.accessToken, JSON.stringify(acc.body));
check('invitation is single-use', (await call('POST', '/auth/invitation/accept', null, { token: link, password: 'ParentPass123' })).status === 400);
const parent = await login(phoneLocal, 'ParentPass123');
check('parent logs in with phone number', !!parent);
check('parent sees own child', (await call('GET', `/students/${sid}`, parent)).status === 200);

const enr = await call('POST', `/students/${sid}/enrollments`, admin, { classId: session.class.id });
check('enrolled', enr.status === 201 && enr.body.data.status === 'ACTIVE', JSON.stringify(enr.body));
check('parent enrollment notification has arrived before testing unread counts', await waitFor(async () => {
  const inbox = await call('GET', '/notifications', parent);
  return inbox.body?.data?.some((n) => n.event === 'ENROLLMENT_CONFIRMED');
}));
await call('POST', `/attendance/sessions/${session.id}/open`, scanner);
const studentNo = appr.body.data.studentNo;
// Offline check-in recorded 30 minutes ago on the scanner device, synced now.
const sync = await call('POST', '/attendance/sync', scanner, { events: [{ sessionId: session.id, studentNo, direction: 'IN', idempotencyKey: crypto.randomUUID(), deviceTime: new Date(Date.now() - 30 * 60_000) }] });
check('offline check-in synced', sync.body?.data?.[0]?.ok === true, JSON.stringify(sync.body));
const qr = (await call('GET', '/attendance/my-qr', student)).body?.data?.qr;
if (!qr) throw new Error('Student could not obtain a digital attendance QR');
const out = await call('POST', '/attendance/scan', scanner, { sessionId: session.id, qr, direction: 'OUT', idempotencyKey: crypto.randomUUID(), deviceTime: new Date() });
check('live digital QR check-out recorded', out.body?.data?.status === 'RECORDED' && ['CHECKED_OUT', 'EARLY_DEPARTURE'].includes(out.body.data.attendanceStatus), JSON.stringify(out.body));
check('second check-out is duplicate', (await call('POST', '/attendance/scan', scanner, { sessionId: session.id, studentNo, direction: 'OUT', idempotencyKey: crypto.randomUUID(), deviceTime: new Date() })).body?.data?.status === 'DUPLICATE');

const inbox = await waitFor(async () => {
  const r = await call('GET', '/notifications', parent);
  const ev = (r.body.data ?? []).map((n) => n.event);
  return ev.includes('ATTENDANCE_CHECK_IN') && ev.includes('ATTENDANCE_CHECK_OUT') ? r.body.data : null;
});
check('parent received check-in + check-out', !!inbox);
const cin = inbox?.find((n) => n.event === 'ATTENDANCE_CHECK_IN');
check('check-in text in Sinhala with sender', /^ඔබගේ දරුවා .+ අද (පෙ|ප)\.ව\. \d{1,2}\.\d{2} ට .+ පන්තියට පැමිණ ඇත\. – Sipsara Knowledge Hub/.test(cin?.body ?? ''), cin?.body);
check('delayed offline check-in flagged to parent', (cin?.body ?? '').includes('ප්‍රමාද වී'), cin?.body);
const cout = inbox?.find((n) => n.event === 'ATTENDANCE_CHECK_OUT');
check('check-out text', /පන්තියෙන් පිටවීම සටහන් කර ඇත/.test(cout?.body ?? ''), cout?.body);
const del = await waitFor(async () => {
  const d = (await call('GET', '/notifications/deliveries?channel=SMS&pageSize=50', admin)).body.data.filter((x) => x.target === phone && x.notification.event.startsWith('ATTENDANCE'));
  return d.length >= 2 && d.every((x) => x.status !== 'QUEUED' && x.status !== 'PROCESSING') ? d : null;
});
check('SMS deliveries honestly marked DEV_LOGGED (no provider configured)', del?.every((d) => d.status === 'DEV_LOGGED'), JSON.stringify(del));
check('parent cannot read delivery log', (await call('GET', '/notifications/deliveries', parent)).status === 403);
check('mark all read', (await call('POST', '/notifications/read-all', parent)).status === 204 && (await call('GET', '/notifications', parent)).body.meta.unread === 0);
check('live monitor', (await call('GET', '/attendance/live', scanner)).body?.data?.some((s) => s.id === session.id));

const recipientInbox = async (token) => (await call('GET', '/notifications?pageSize=100', token)).body?.data ?? [];
const studentEvents = await waitFor(async () => {
  const rows = await recipientInbox(student);
  return rows.some((n) => n.event === 'STUDENT_ATTENDANCE_CHECK_OUT') ? rows : null;
});
const studentCheckIn = studentEvents?.filter((n) => n.event === 'STUDENT_ATTENDANCE_CHECK_IN');
check('student gets exactly one English arrival notification', studentCheckIn?.length === 1 && studentCheckIn[0].body.includes('Your arrival'));
check('student gets exactly one English departure notification', studentEvents?.filter((n) => n.event === 'STUDENT_ATTENDANCE_CHECK_OUT' && n.body.includes('Your departure')).length === 1);
check('parent cannot change the student notification', studentCheckIn?.length === 1 && (await call('POST', `/notifications/${studentCheckIn[0].id}/read`, parent)).status === 404);
const studentPush = await waitFor(async () => {
  const rows = (await call('GET', '/notifications/deliveries?channel=PUSH&pageSize=100', admin)).body.data;
  const attendance = rows.filter((d) => d.target === pushToken && d.notification.event.startsWith('STUDENT_ATTENDANCE_'));
  return attendance.length === 2 && attendance.every((d) => d.status === 'DEV_LOGGED');
});
check('student attendance push uses the isolated test adapter', studentPush);
check('student attendance creates no SMS deliveries', !(await call('GET', '/notifications/deliveries?channel=SMS&pageSize=100', admin)).body.data.some((d) => d.notification.event.startsWith('STUDENT_ATTENDANCE_')));
const tomorrow = colomboAt(24 * 60).date;
check('student disables schedule push', (await call('PUT', '/notifications/preferences', student, {
  items: [{ category: 'SCHEDULE', channel: 'PUSH', enabled: false }],
})).status === 204);
const extra = await call('POST', `/classes/${session.class.id}/sessions`, admin, { date: tomorrow, startTime: '10:00', endTime: '11:00', kind: 'EXTRA' });
check('extra lesson created', extra.status === 201, JSON.stringify(extra.body));
async function checkScheduleEvent(event, en) {
  const rows = await waitFor(async () => {
    const studentRows = (await recipientInbox(student)).filter((n) => n.event === event);
    const parentRows = (await recipientInbox(parent)).filter((n) => n.event === event);
    return studentRows.length && parentRows.length ? { studentRows, parentRows } : null;
  });
  check(`${event} persisted once for the student in English`, rows?.studentRows.length === 1 && en.test(rows.studentRows[0].body));
  check(`${event} persisted once for the parent in Sinhala`, rows?.parentRows.length === 1 && rows.parentRows[0].body.includes('දැනුම්දීම් පන්තිය'));
}
await checkScheduleEvent('CLASS_ADDED', /extra Notify Class/);
const moved = await call('POST', `/sessions/${extra.body.data.id}/reschedule`, admin, { date: tomorrow, startTime: '11:00', endTime: '12:00', reason: 'Notification test' });
check('extra lesson rescheduled', moved.status === 201, JSON.stringify(moved.body));
await checkScheduleEvent('CLASS_RESCHEDULED', /has been moved/);
check('rescheduled lesson cancelled', (await call('POST', `/sessions/${moved.body.data.id}/cancel`, admin, { reason: 'Notification test' })).status === 204);
await checkScheduleEvent('CLASS_CANCELLED', /has been cancelled/);
const slot = await call('POST', `/classes/${session.class.id}/schedules`, admin, { dayOfWeek: new Date(tomorrow + 'T12:00:00Z').getUTCDay(), startTime: '14:00', endTime: '15:00', validFrom: tomorrow });
const scheduleId = slot.body?.data?.schedule?.id;
if (!scheduleId) throw new Error(`Notification schedule creation failed (${slot.status})`);
check('weekly slot paused', (await call('POST', `/schedules/${scheduleId}/pause`, admin, { future: 'remove', reason: 'Notification test break' })).status === 200);
await checkScheduleEvent('CLASS_PAUSED', /classes are paused/);
check('weekly slot resumed', (await call('POST', `/schedules/${scheduleId}/resume`, admin)).status === 200);
await checkScheduleEvent('CLASS_RESUMED', /classes restart/);
const schedulePush = (await call('GET', '/notifications/deliveries?channel=PUSH&pageSize=100', admin)).body.data;
const studentSchedulePush = schedulePush.filter((d) => d.target === pushToken && d.notification.category === 'SCHEDULE');
check('schedule push preference suppresses delivery while preserving the inbox', studentSchedulePush.length === 5 && studentSchedulePush.every((d) => d.status === 'SKIPPED' && d.lastError === 'PREFERENCE_OFF'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
