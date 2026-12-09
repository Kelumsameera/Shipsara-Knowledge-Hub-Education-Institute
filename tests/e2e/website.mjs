// Public website management E2E: teacher profiles (subjects, photo, public visibility), contact-message inbox,
// CMS page SEO fields and draft privacy.
import { isolatedApi } from './_guard.mjs';
const API = await isolatedApi();
const PW = 'Shipsara@2026';
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${cond ? '' : extra}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json = null; try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: r.status, body: json, headers: r.headers };
}
for (let i = 0; i < 30; i++) { try { if ((await fetch(API + '/health/live')).ok) break; } catch {} await sleep(1000); }
const login = async (id) => (await call('POST', '/auth/login', null, { identifier: id, password: PW })).body?.data?.accessToken;
const admin = await login('admin@dev.skh.local');
const parent = await login('parent@dev.skh.local');
const tag = Date.now().toString(36);

// ── Teacher profile ──────────────────────────────────────
const created = await call('POST', '/teachers', admin, { fullName: `Web Teacher ${tag}`, email: `t-${tag}@example.test`, qualifications: 'BSc (as entered)', subjects: 'ICT', subjectsSi: 'තොරතුරු තාක්ෂණය', bio: 'Bio', bioSi: 'හැඳින්වීම', isPublic: false });
check('teacher created with subjects', created.status === 201 && created.body?.data?.subjects === 'ICT', JSON.stringify(created.body));
const tid = created.body?.data?.id;
// 1x1 PNG
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
async function upload(token, file, type) {
  const fd = new FormData(); fd.append('file', new Blob([file], { type }), 'p.png');
  const r = await fetch(`${API}/teachers/${tid}/photo`, { method: 'POST', headers: { 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: fd });
  return { status: r.status, body: await r.json().catch(() => null) };
}
check('parent cannot upload a teacher photo', (await upload(parent, png, 'image/png')).status === 403);
check('non-image rejected', (await upload(admin, Buffer.from('hello'), 'text/plain')).status === 400);
const up = await upload(admin, png, 'image/png');
check('admin uploads photo', up.status === 201 && /^teacher-photos\//.test(up.body?.data?.photoKey ?? ''), JSON.stringify(up.body));
check('staff can preview photo', (await call('GET', `/teachers/${tid}/photo`, admin)).status === 200);
check('photo hidden publicly while profile is private', (await call('GET', `/public/teachers/${tid}/photo`)).status === 404);
check('private teacher not listed publicly', !((await call('GET', '/public/teachers')).body?.data ?? []).some((t) => t.id === tid));
await call('PATCH', `/teachers/${tid}`, admin, { isPublic: true });
const pub = ((await call('GET', '/public/teachers')).body?.data ?? []).find((t) => t.id === tid);
check('public teacher listed with subjects and photo', pub?.subjectsSi === 'තොරතුරු තාක්ෂණය' && !!pub?.photoKey, JSON.stringify(pub));
check('public listing exposes no contact or pay data', pub && !('paymentModel' in pub) && !('userId' in pub) && !('user' in pub));
const img = await fetch(`${API}/public/teachers/${tid}/photo`);
check('public photo served as image', img.status === 200 && img.headers.get('content-type') === 'image/png');
check('remove photo', (await call('DELETE', `/teachers/${tid}/photo`, admin)).status === 204);
check('photo gone after removal', (await call('GET', `/public/teachers/${tid}/photo`)).status === 404);
await call('PATCH', `/teachers/${tid}`, admin, { isPublic: false });

// ── Contact messages ─────────────────────────────────────
const msg = await call('POST', '/public/contact', null, { name: `Web Visitor ${tag}`, email: `visitor-${tag}@example.test`, message: 'Hello, please send class times.' });
check('contact form accepted', msg.status === 202 || msg.status === 201, JSON.stringify(msg.body));
check('invalid email rejected', (await call('POST', '/public/contact', null, { name: 'X Y', email: 'nope', message: 'Hello there friend' })).status === 400);
check('parent cannot read inbox', (await call('GET', '/admin/contact-messages', parent)).status === 403);
const inbox = (await call('GET', '/admin/contact-messages', admin)).body?.data ?? [];
const row = inbox.find((m) => m.email === `visitor-${tag}@example.test`);
check('message stored and listed', !!row && !row.handledAt, JSON.stringify(inbox.slice(0, 2)));
check('inbox never exposes the IP hash', row && !('ipHash' in row));
check('mark handled', (await call('POST', `/admin/contact-messages/${row?.id}/handled`, admin, { handled: true })).status === 204);
check('handled state saved', !!((await call('GET', '/admin/contact-messages', admin)).body?.data ?? []).find((m) => m.id === row?.id)?.handledAt);
check('unknown message 404', (await call('POST', '/admin/contact-messages/00000000-0000-4000-8000-000000000000/handled', admin, { handled: true })).status === 404);

// ── CMS SEO fields and drafts ────────────────────────────
const slug = 'packages';
const save = await call('PUT', `/admin/cms/pages/${slug}`, admin, { titleEn: 'Packages', bodyEn: 'Draft text', isPublished: false, seoTitleEn: 'Packages SEO', heroImage: '/brand/logo.png' });
check('page saved with SEO fields', save.status === 200 || save.status === 201, JSON.stringify(save.body));
check('unpublished page is not public', (await call('GET', `/public/pages/${slug}`)).status === 404);
check('unsafe header image rejected', (await call('PUT', `/admin/cms/pages/${slug}`, admin, { titleEn: 'Packages', bodyEn: 'x', isPublished: false, heroImage: 'javascript:alert(1)' })).status === 400);
await call('PUT', `/admin/cms/pages/${slug}`, admin, { titleEn: 'Packages', bodyEn: 'Published text', isPublished: true, seoTitleEn: 'Packages SEO', seoDescEn: 'Desc' });
const pg = await call('GET', `/public/pages/${slug}`);
check('published page returns SEO fields', pg.body?.data?.seoTitleEn === 'Packages SEO' && pg.body?.data?.seoDescEn === 'Desc', JSON.stringify(pg.body));
await call('PUT', `/admin/cms/pages/${slug}`, admin, { titleEn: 'Packages', bodyEn: 'x', isPublished: false });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
