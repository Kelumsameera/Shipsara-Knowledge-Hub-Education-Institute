// LMS E2E: authoring, private video upload, entitlement via package subscription, sequential locks,
// signed Range streaming, progress, automatic completion certificate and public verification.
import { isolatedApi } from './_guard.mjs';
const API = await isolatedApi();
const ORIGIN = API.replace(/\/api\/v1$/, '');
let pass = 0, fail = 0;
const check = (n, c, x = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`); };
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 429) { await new Promise((res) => setTimeout(res, 15000)); return call(method, path, token, body); }
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null };
}
const login = async (id) => (await call('POST', '/auth/login', null, { identifier: id, password: 'Shipsara@2026' })).body?.data?.accessToken;
for (let i = 0; i < 30; i++) { try { if ((await fetch(API + '/health/live')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 1000)); }
const [teacher, student, parent, accountant, reception] = await Promise.all(['teacher@dev.skh.local', 'SKH-2026-000001', 'parent@dev.skh.local', 'accountant@dev.skh.local', 'reception@dev.skh.local'].map(login));
const sid = (await call('GET', '/students?q=SKH-2026-000001', reception)).body.data[0].id;
const tag = Date.now().toString(36);

const c = await call('POST', '/courses', teacher, { slug: `algebra-${tag}`, titleEn: 'Algebra basics', titleSi: 'වීජ ගණිතය මූලික', sequential: true, isPublished: true });
check('teacher creates course', c.status === 201, JSON.stringify(c.body));
const cid = c.body.data.id;
check('student cannot create course', (await call('POST', '/courses', student, { slug: `x-${tag}`, titleEn: 'xx' })).status === 403);
const sec = await call('POST', `/courses/${cid}/sections`, teacher, { titleEn: 'Week 1' });
const l1 = await call('POST', '/lessons', teacher, { sectionId: sec.body.data.id, titleEn: 'Expressions', bodyEn: 'Notes for lesson one', sortOrder: 1 });
const l2 = await call('POST', '/lessons', teacher, { sectionId: sec.body.data.id, titleEn: 'Equations', sortOrder: 2 });
check('lessons created', l1.status === 201 && l2.status === 201);

const up = async (mime, bytes) => { const fd = new FormData(); fd.append('file', new Blob([bytes], { type: mime }), 'clip'); const r = await fetch(`${API}/lessons/${l1.body.data.id}/video`, { method: 'POST', headers: { authorization: `Bearer ${teacher}` }, body: fd }); return { status: r.status, body: await r.json() }; };
check('non-video upload rejected', (await up('text/html', '<script>alert(1)</script>')).status === 400);
const vid = await up('video/mp4', new Uint8Array(Array.from({ length: 4096 }, (_, i) => i % 256)));
check('video uploaded', vid.status === 201 && vid.body.data.sizeBytes === 4096, JSON.stringify(vid.body));

let o = await call('GET', `/courses/algebra-${tag}/learn`, student);
check('outline locked without access', o.status === 200 && o.body.data.entitled === false && o.body.data.sections[0].lessons[0].lock === 'NO_ACCESS', JSON.stringify(o.body));
check('lesson blocked without access', (await call('GET', `/lessons/${l1.body.data.id}`, student)).status === 403);

const pk = await call('POST', '/finance/packages', accountant, { code: `ALG${tag.toUpperCase().slice(-6)}`, nameEn: 'Algebra course', type: 'SINGLE_COURSE', price: 100000, durationDays: 90, courseIds: [cid] });
check('package with course', pk.status === 201, JSON.stringify(pk.body));
const sub = await call('POST', `/students/${sid}/subscriptions`, parent, { packageId: pk.body.data.id });
check('lesson still blocked while unpaid', (await call('GET', `/lessons/${l1.body.data.id}`, student)).status === 403);
await call('POST', '/finance/payments', reception, { studentId: sid, method: 'CASH', amount: 100000, invoiceId: sub.body.data.invoice.id });

o = await call('GET', `/courses/algebra-${tag}/learn`, student);
const [s1, s2] = o.body.data.sections[0].lessons;
check('entitled after payment', o.body.data.entitled === true && s1.lock === null, JSON.stringify(o.body.data));
check('second lesson locked (sequential)', s2.lock === 'SEQUENTIAL');
check('sequential enforced on lesson API', (await call('GET', `/lessons/${l2.body.data.id}`, student)).status === 403);

const les = await call('GET', `/lessons/${l1.body.data.id}`, student);
check('lesson returns signed video URL', les.status === 200 && /^\/api\/v1\/media\/stream\//.test(les.body.data.videoUrl), JSON.stringify(les.body));
const vurl = ORIGIN + les.body.data.videoUrl;
const part = await fetch(vurl, { headers: { range: 'bytes=0-3' } });
const bytes = new Uint8Array(await part.arrayBuffer());
check('range request returns 206 + 4 bytes', part.status === 206 && bytes.length === 4 && part.headers.get('content-range') === 'bytes 0-3/4096', `${part.status} ${part.headers.get('content-range')}`);
check('no-store caching', part.headers.get('cache-control')?.includes('no-store'));
check('tampered token rejected', (await fetch(vurl.slice(0, -2) + 'xx')).status === 403);
check('storage path not exposed', !JSON.stringify(les.body).includes('videos/'));

check('parent cannot write progress', (await call('PUT', `/lessons/${l1.body.data.id}/progress`, parent, { positionSec: 10, completed: true })).status === 403);
const p1 = await call('PUT', `/lessons/${l1.body.data.id}/progress`, student, { positionSec: 120, completed: true });
check('progress saved', p1.status === 200 && p1.body.data.certificate === null, JSON.stringify(p1.body));
check('next lesson unlocked', (await call('GET', `/lessons/${l2.body.data.id}`, student)).status === 200);
const p2 = await call('PUT', `/lessons/${l2.body.data.id}/progress`, student, { positionSec: 60, completed: true });
const cert = p2.body.data.certificate;
check('certificate issued on completion', !!cert && /^CERT-\d{4}-\d{6}$/.test(cert.number), JSON.stringify(p2.body));
const again = await call('PUT', `/lessons/${l2.body.data.id}/progress`, student, { positionSec: 61, completed: true });
check('certificate issued once', again.body.data.certificate?.number === cert.number);
const ver = await call('GET', `/public/certificates/${cert.verifyCode}`, null);
check('public verification', ver.status === 200 && ver.body.data.valid === true && ver.body.data.titleEn === 'Algebra basics' && !('studentId' in ver.body.data), JSON.stringify(ver.body));
check('unknown code → 404', (await call('GET', '/public/certificates/nope', null)).status === 404);
const mine = await call('GET', `/me/courses`, student);
check('my courses shows progress', mine.body.data.some((x) => x.id === cid && x.completed === 2 && x.lessons === 2), JSON.stringify(mine.body));
check('parent views child courses', (await call('GET', `/me/courses?studentId=${sid}`, parent)).status === 200);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
