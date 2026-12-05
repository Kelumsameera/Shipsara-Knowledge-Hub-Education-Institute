// Online classes / Zoom E2E (DEV adapter — no Zoom credentials; webhook signed with the LOCAL test secret).
import { createHmac } from 'node:crypto';
const API = process.env.API ?? 'http://localhost:4000/api/v1';
const SECRET = process.env.ZOOM_WEBHOOK_SECRET ?? 'local-zoom-webhook-test-secret';
let pass = 0, fail = 0;
const check = (n, c, x = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`); };
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 429) { await new Promise((res) => setTimeout(res, 15000)); return call(method, path, token, body); }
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

// Isolation: cancel leftover sessions from earlier runs of this test so the shared sample teacher has no clashes.
for (const x of (await call('GET', '/zoom/meetings', admin)).body.data) if (/^Online Maths [A-Z0-9]{5}$/.test(x.class.nameEn) && ['SCHEDULED', 'READY', 'LIVE'].includes(x.status)) await call('POST', `/sessions/${x.id}/cancel`, admin, { reason: 'E2E cleanup' });
// Colombo local clock (UTC+05:30, no DST)
const col = (d) => new Date(d.getTime() + 330 * 60_000).toISOString();
const at = (minFromNow) => { const s = col(new Date(Date.now() + minFromNow * 60_000)); return { date: s.slice(0, 10), time: s.slice(11, 16) }; };
const a = at(5); let b = at(65); if (b.date !== a.date) b = { date: a.date, time: '23:59' }; // never cross midnight
const cls = await call('POST', '/classes', admin, { code: `ZM-${tag}`, nameEn: `Online Maths ${tag}`, nameSi: 'ඔන්ලයින් ගණිතය', branchId, subjectId, capacity: 30, monthlyFee: 0, mode: 'ONLINE', teacherIds: [tId] });
check('create online class', cls.status === 201, JSON.stringify(cls.body));
const cid = cls.body.data.id;
check('enrol student', (await call('POST', `/students/${sid}/enrollments`, admin, { classId: cid })).status === 201);
const s1 = await call('POST', `/classes/${cid}/sessions`, admin, { date: a.date, startTime: a.time, endTime: b.time });
const tomorrow = col(new Date(Date.now() + 86_400_000)).slice(0, 10);
const s2 = await call('POST', `/classes/${cid}/sessions`, admin, (() => { const h = 6 + Math.floor(Math.random() * 14), m = Math.floor(Math.random() * 6) * 10; const p = (n) => String(n).padStart(2, '0'); return { date: tomorrow, startTime: `${p(h)}:${p(m)}`, endTime: `${p(h)}:${p(m + 9)}` }; })());
check('sessions created', s1.status === 201 && s2.status === 201, JSON.stringify(s1.body));
const S1 = s1.body.data.id, S2 = s2.body.data.id;

const rec = await call('POST', '/zoom/reconcile', admin);
check('reconcile creates DEV meetings', rec.status === 200 && rec.body.data.mode === 'DEV' && rec.body.data.created >= 2, JSON.stringify(rec.body));
check('teacher cannot run reconcile', (await call('POST', '/zoom/reconcile', teacher)).status === 403);
const health = await call('GET', '/zoom/health', admin);
check('health reports DEV mode honestly', health.body.data.mode === 'DEV' && health.body.data.configured === false);

const mine = await call('GET', '/me/online-classes', student);
const today = mine.body.data.today.find((x) => x.id === S1);
check('student sees today\'s class with join allowed', !!today && today.canJoin === true && today.isDev === true && today.teacher?.fullName === 'Sample Teacher', JSON.stringify(mine.body));
check('dashboard list has no join URLs', !JSON.stringify(mine.body).includes('invalid/j/'));
check('upcoming class listed', mine.body.data.upcoming.some((x) => x.id === S2 && x.blockedReason === 'TOO_EARLY'));
const join = await call('GET', `/sessions/${S1}/join`, student);
check('student gets join link only', join.status === 200 && join.body.data.joinUrl.includes('zoom-dev.invalid/j/') && !('startUrl' in join.body.data), JSON.stringify(join.body));
check('too-early join refused', (await call('GET', `/sessions/${S2}/join`, student)).body?.error?.code === 'TOO_EARLY');
check('parent cannot join', (await call('GET', `/sessions/${S1}/join`, parent)).status === 403);
const pv = await call('GET', `/me/online-classes?studentId=${sid}`, parent);
check('parent sees schedule without join', pv.status === 200 && pv.body.data.today.find((x) => x.id === S1)?.canJoin === false);
const host = await call('GET', `/sessions/${S1}/host`, teacher);
check('assigned teacher gets host link', host.status === 200 && host.body.data.startUrl.includes('zoom-dev.invalid/s/'), JSON.stringify(host.body));
check('reception cannot get host link', (await call('GET', `/sessions/${S1}/host`, reception)).status === 403);
check('student cannot get host link', (await call('GET', `/sessions/${S1}/host`, student)).status === 403);

// Webhooks
const meetings = (await call('GET', `/zoom/meetings`, admin)).body.data;
const ext = meetings.find((m) => m.id === S1)?.zoomMeeting;
check('admin meeting list', !!ext && ext.isDev === true);
const extId = (await call('GET', `/zoom/meetings`, admin)).body.data.length; // touch
const post = async (obj, sign = true, tsOff = 0) => {
  const raw = JSON.stringify(obj); const ts = String(Math.floor(Date.now() / 1000) + tsOff);
  const sig = 'v0=' + createHmac('sha256', SECRET).update(`v0:${ts}:${raw}`).digest('hex');
  const r = await fetch(`${API}/zoom/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-zm-request-timestamp': ts, 'x-zm-signature': sign ? sig : 'v0=bad' }, body: raw });
  return { status: r.status, body: await r.json() };
};
const val = await post({ event: 'endpoint.url_validation', payload: { plainToken: 'abc123' } });
check('url validation handshake', val.body.encryptedToken === createHmac('sha256', SECRET).update('abc123').digest('hex'), JSON.stringify(val.body));
const devExternal = `DEV-${S1.slice(0, 8)}`;
const started = { event: 'meeting.started', event_ts: Date.now(), payload: { object: { id: devExternal } } };
check('unsigned webhook rejected', (await post(started, false)).status === 403);
check('stale timestamp rejected', (await post(started, true, -3600)).status === 403);
check('signed meeting.started accepted', (await post(started)).body.ok === true);
check('replay ignored', (await post(started)).body.duplicate === true);
const sess = (await call('GET', `/zoom/meetings`, admin)).body.data.find((m) => m.id === S1);
check('session marked LIVE', sess.status === 'LIVE' && sess.zoomMeeting.status === 'LIVE', JSON.stringify(sess));
const pj = { event: 'meeting.participant_joined', event_ts: Date.now(), payload: { object: { id: devExternal, participant: { participant_uuid: `p-${tag}`, user_name: 'Student', email: 'nobody@example.invalid', join_time: new Date().toISOString() } } } };
await post(pj);
const oa = await call('GET', `/sessions/${S1}/online-attendance`, teacher);
check('participant recorded (click + webhook)', oa.status === 200 && oa.body.data.length >= 2, JSON.stringify(oa.body));

// Manual fallback and cancellation
check('http manual link rejected', (await call('PUT', `/sessions/${S2}/meeting`, teacher, { joinUrl: 'http://meet.example.com/x' })).status === 400);
const man = await call('PUT', `/sessions/${S2}/meeting`, teacher, { joinUrl: 'https://meet.example.com/abc-defg-hij' });
check('teacher sets manual link', man.status === 200 && man.body.data.isManualLink === true, JSON.stringify(man.body));
check('cancel session', (await call('POST', `/sessions/${S1}/cancel`, admin, { reason: 'Teacher unwell (test)' })).status === 204);
await call('POST', '/zoom/reconcile', admin);
const after = (await call('GET', `/zoom/meetings`, admin)).body.data.find((m) => m.id === S1);
check('meeting cancelled after session cancel', after.zoomMeeting.status === 'CANCELLED', JSON.stringify(after));
check('join refused for cancelled class', (await call('GET', `/sessions/${S1}/join`, student)).body?.error?.code === 'CANCELLED');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
