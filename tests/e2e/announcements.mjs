// Announcements: audience targeting, class scope, emergency SMS via outbox, permissions.
import { isolatedApi } from './_guard.mjs';
const API = await isolatedApi();
let pass = 0, fail = 0;
const check = (n, c, x = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`); };
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 429) { await new Promise((res) => setTimeout(res, 15000)); return call(method, path, token, body); }
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms = 20000) { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await sleep(500); } return null; }
const login = async (id) => (await call('POST', '/auth/login', null, { identifier: id, password: 'Shipsara@2026' })).body?.data?.accessToken;
for (let i = 0; i < 40; i++) { try { if ((await fetch(API + '/health/live')).ok) break; } catch {} await sleep(1000); }
const [admin, teacher, student, parent] = await Promise.all(['admin@dev.skh.local', 'teacher@dev.skh.local', 'SKH-2026-000001', 'parent@dev.skh.local'].map(login));
const tag = Date.now().toString(36);

check('student cannot publish', (await call('POST', '/announcements', student, { titleEn: 'Nope', bodyEn: 'Nope', audience: 'STUDENTS' })).status === 403);
check('class audience requires class', (await call('POST', '/announcements', admin, { titleEn: 'Class msg', bodyEn: 'Body', audience: 'CLASS' })).status === 400);
const a1 = await call('POST', '/announcements', admin, { titleEn: `Students only ${tag}`, bodyEn: 'Hello students', titleSi: 'සිසුන්ට', bodySi: 'ආයුබෝවන්', audience: 'STUDENTS' });
check('admin publishes to students', a1.status === 201, JSON.stringify(a1.body));
const a2 = await call('POST', '/announcements', admin, { titleEn: `Parents only ${tag}`, bodyEn: 'Hello parents', audience: 'PARENTS' });
const a3 = await call('POST', '/announcements', admin, { titleEn: `Future ${tag}`, bodyEn: 'Later', audience: 'STUDENTS', publishAt: new Date(Date.now() + 86_400_000).toISOString() });
check('scheduled announcement created', a3.status === 201);

const sf = (await call('GET', '/me/announcements', student)).body.data.map((x) => x.id);
check('student sees student announcement', sf.includes(a1.body.data.id));
check('student does not see parent announcement', !sf.includes(a2.body.data.id));
check('student does not see future announcement', !sf.includes(a3.body.data.id));
const pf = (await call('GET', '/me/announcements', parent)).body.data.map((x) => x.id);
check('parent sees parent announcement, not student one', pf.includes(a2.body.data.id) && !pf.includes(a1.body.data.id));
check('teacher sees neither', !(await call('GET', '/me/announcements', teacher)).body.data.some((x) => [a1.body.data.id, a2.body.data.id].includes(x.id)));

const inbox = await waitFor(async () => (await call('GET', '/notifications', student)).body.data.find((n) => n.event === 'ANNOUNCEMENT' && n.body.includes(tag) || n.event === 'ANNOUNCEMENT' && n.data?.announcementId === a1.body.data.id));
check('student notified in-app (outbox)', !!inbox);

const cls = (await call('GET', '/classes?pageSize=50', admin)).body.data.find((c) => c.code === 'G11-MATH-A') ?? (await call('GET', '/classes?pageSize=50', admin)).body.data[0];
const a4 = await call('POST', '/announcements', admin, { titleEn: `Urgent ${tag}`, bodyEn: 'Class closed today', audience: 'CLASS', classId: cls.id, isEmergency: true });
check('emergency class announcement', a4.status === 201, JSON.stringify(a4.body));
const sms = await waitFor(async () => { const d = (await call('GET', '/notifications/deliveries?channel=SMS&pageSize=100', admin)).body.data.filter((d) => d.notification.event === 'ANNOUNCEMENT_URGENT'); return d.length ? d : null; });
check('urgent announcement queued as SMS (dev adapter, not claimed delivered)', sms?.length > 0 && sms.every((d) => d.status !== 'DELIVERED'), JSON.stringify(sms?.slice(0, 2)));
check('teacher cannot broadcast to all students', (await call('POST', '/announcements', teacher, { titleEn: 'All students', bodyEn: 'Broadcast', audience: 'STUDENTS' })).status === 403);
check('teacher cannot delete', (await call('DELETE', `/announcements/${a1.body.data.id}`, teacher)).status === 403);
for (const a of [a1, a2, a3, a4]) await call('DELETE', `/announcements/${a.body.data.id}`, admin);
check('deleted announcements gone from feed', !(await call('GET', '/me/announcements', student)).body.data.some((x) => x.id === a1.body.data.id));
console.log(`\n${pass} passed, ${fail} failed`);
