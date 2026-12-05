// Workflow A + B with notifications: approval → invitation → parent account → enrolment → check-in/out → parent alerts.
// Requires running API and worker; WORKER_LOG points at the worker's stdout (dev adapters print messages there).
import { readFileSync } from 'fs';
import { workerLog, colomboAt } from './_fixtures.mjs';
const API = process.env.API ?? 'http://localhost:4000/api/v1';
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
const st = colomboAt(-40); let en = colomboAt(80); if (en.date !== st.date) en = { date: st.date, time: '23:59' };
const nses = await call('POST', `/classes/${ncls.body.data.id}/sessions`, admin, { date: st.date, startTime: st.time, endTime: en.time });
if (nses.status !== 201) { console.error('session create failed', JSON.stringify(nses.body)); process.exit(1); }
const session = (await call('GET', '/attendance/sessions/active', scanner)).body.data.find((x) => x.id === nses.body.data.id);
if (!session) { console.error('test session not reported active'); process.exit(1); }
const phoneLocal = `07${Math.floor(10000000 + Math.random() * 89999999)}`;
const phone = '+94' + phoneLocal.slice(1);

const app = await call('POST', '/students/apply', null, { branchId, fullNameEn: `Notify Test ${Date.now()}`, fullNameSi: 'පරීක්ෂණ සිසුවා', dateOfBirth: '2012-01-01',
  guardian: { fullName: 'Notify Parent', phone: phoneLocal, relation: 'FATHER' }, consentDataProcessing: true });
const sid = app.body.data.id;
const appr = await call('POST', `/students/${sid}/approve`, admin);
check('approved', appr.status === 201);

// Invitation delivered via (dev) SMS — extract the parent link for this phone from the worker log.
const link = await waitFor(() => {
  const lines = readFileSync(LOG, 'utf8').split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes('[DEV SMS') && lines[i].includes(phone) && lines[i].includes('දෙමාපිය')) return lines[i + 1].match(/token=([\w-]+)/)?.[1];
  }
  return null;
});
check('parent invitation sent by SMS adapter (Sinhala)', !!link);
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
await call('POST', `/attendance/sessions/${session.id}/open`, scanner);
const studentNo = appr.body.data.studentNo;
// Offline check-in recorded 30 minutes ago on the scanner device, synced now.
const sync = await call('POST', '/attendance/sync', scanner, { events: [{ sessionId: session.id, studentNo, direction: 'IN', idempotencyKey: crypto.randomUUID(), deviceTime: new Date(Date.now() - 30 * 60_000) }] });
check('offline check-in synced', sync.body?.data?.[0]?.ok === true, JSON.stringify(sync.body));
const out = await call('POST', '/attendance/scan', scanner, { sessionId: session.id, studentNo, direction: 'OUT', idempotencyKey: crypto.randomUUID(), deviceTime: new Date() });
check('live check-out recorded', out.body?.data?.status === 'RECORDED' && ['CHECKED_OUT', 'EARLY_DEPARTURE'].includes(out.body.data.attendanceStatus), JSON.stringify(out.body));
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

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
