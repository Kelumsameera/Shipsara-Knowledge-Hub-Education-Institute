// Website gallery and events, and what the public course pages may show.
import { isolatedApi } from './_guard.mjs';
const API = await isolatedApi();
const PW = 'Shipsara@2026';
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${cond ? '' : extra}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const send = async (method, path, token, body) => {
  const form = body instanceof FormData;
  const r = await fetch(API + path, { method, headers: { ...(form ? {} : { 'content-type': 'application/json' }), 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: form ? body : body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json = null; try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  return { status: r.status, body: json, data: json?.data, code: json?.error?.code, headers: r.headers };
};
for (let i = 0; i < 30; i++) { try { if ((await fetch(API + '/health/live')).ok) break; } catch {} await sleep(1000); }
const login = async (id) => (await send('POST', '/auth/login', null, { identifier: id, password: PW })).data?.accessToken;
const admin = await login('admin@dev.skh.local');
const parent = await login('parent@dev.skh.local');
const tag = Date.now().toString(36);
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const form = (fields, bytes = png, type = 'image/png') => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); if (bytes) f.set('file', new Blob([bytes], { type }), 'p.png'); return f; };

// ── Gallery ──────────────────────────────────────────────
check('parent cannot add a gallery photo', (await send('POST', '/admin/site/gallery/photo', parent, form({ permission: 'true' }))).status === 403);
check('visitor cannot add a gallery photo', (await send('POST', '/admin/site/gallery/photo', null, form({ permission: 'true' }))).status === 401);
check('photo without confirmed permission refused', (await send('POST', '/admin/site/gallery/photo', admin, form({ captionEn: 'x' }))).status === 400);
const fake = await send('POST', '/admin/site/gallery/photo', admin, form({ permission: 'true' }, Buffer.from('<svg onload=alert(1)>')));
check('a file that only claims to be a picture is refused', fake.code === 'FILE_CONTENT_MISMATCH', JSON.stringify(fake.body));
const photo = await send('POST', '/admin/site/gallery/photo', admin, form({ permission: 'true', captionEn: `Photo ${tag}`, captionSi: 'ඡායාරූපය' }));
check('photo added', photo.status === 201 && photo.data?.kind === 'PHOTO', JSON.stringify(photo.body));
const img = await fetch(`${API}/public/site-image/${photo.data?.id}?k=1`);
check('photo served publicly as a picture', img.status === 200 && img.headers.get('content-type') === 'image/png' && Buffer.from(await img.arrayBuffer()).equals(png));
check('bad video link refused', (await send('POST', '/admin/site/gallery/video', admin, { url: 'https://evil.test/watch?v=abcdefghijk' })).status === 400);
check('lookalike video host refused', (await send('POST', '/admin/site/gallery/video', admin, { url: 'https://youtube.com.evil.test/watch?v=abcdefghijk' })).status === 400);
const ids = await Promise.all(['https://www.youtube.com/watch?v=abcdefghijk&t=3', 'https://youtu.be/ABCDEFGHIJK', 'https://www.youtube.com/shorts/a-c_e-g_i-k'].map((url) => send('POST', '/admin/site/gallery/video', admin, { url, captionEn: tag })));
check('YouTube links accepted', ids.every((r) => r.status === 201) && ids.map((r) => r.data?.youtubeId).join() === 'abcdefghijk,ABCDEFGHIJK,a-c_e-g_i-k', JSON.stringify(ids.map((r) => r.body)));
const list = async () => (await send('GET', '/public/gallery')).data ?? [];
check('four items saved although three were added at the same time', (await list()).length === 4, String((await list()).length));
await send('PATCH', `/admin/site/gallery/${photo.data.id}`, admin, { move: 'UP' });
const moved = (await list()).findIndex((g) => g.id === photo.data.id);
check('photo moved up one place', moved === 2, String(moved));
await send('PATCH', `/admin/site/gallery/${photo.data.id}`, admin, { captionEn: `New ${tag}` });
const edited = (await list()).find((g) => g.id === photo.data.id);
check('caption changed, the other language and place kept', edited?.captionEn === `New ${tag}` && edited?.captionSi === 'ඡායාරූපය' && (await list()).findIndex((g) => g.id === photo.data.id) === 2, JSON.stringify(edited));
check('photo removed', (await send('DELETE', `/admin/site/gallery/${photo.data.id}`, admin)).status === 204);
check('picture is gone after removal', (await send('GET', `/public/site-image/${photo.data.id}`)).status === 404);
check('removing twice is 404', (await send('DELETE', `/admin/site/gallery/${photo.data.id}`, admin)).status === 404);

// ── Events ───────────────────────────────────────────────
const ev = { titleEn: `Robotics day ${tag}`, titleSi: 'රොබෝ දිනය', textEn: 'Bring a notebook.', placeEn: 'Main hall', startsOn: '2030-02-10', endsOn: '2030-02-11', startTime: '09:00', isPublished: false };
check('parent cannot add an event', (await send('POST', '/admin/site/events', parent, ev)).status === 403);
check('impossible date refused', (await send('POST', '/admin/site/events', admin, { ...ev, startsOn: '2030-02-31', endsOn: null })).status === 400);
check('end before start refused', (await send('POST', '/admin/site/events', admin, { ...ev, endsOn: '2030-02-09' })).status === 400);
const added = await send('POST', '/admin/site/events', admin, ev);
check('event saved as a draft', added.status === 201, JSON.stringify(added.body));
const publicEvent = async () => ((await send('GET', '/public/events')).data ?? []).find((e) => e.id === added.data.id);
check('draft is not public', !(await publicEvent()));
await send('POST', `/admin/site/events/${added.data.id}/picture`, admin, form({}));
check('draft picture is not public', (await send('GET', `/public/site-image/${added.data.id}`)).status === 404);
check('staff can preview the draft picture', (await send('GET', `/admin/site/events/${added.data.id}/picture`, admin)).status === 200);
check('parent cannot list drafts', (await send('GET', '/admin/site/events', parent)).status === 403);
const saved = await send('PUT', `/admin/site/events/${added.data.id}`, admin, { ...ev, isPublished: true });
check('publishing keeps the picture', saved.status === 200 && !!saved.data?.imageKey, JSON.stringify(saved.body));
check('published event is public without internal flags', (await publicEvent())?.titleEn === ev.titleEn && !('isPublished' in (await publicEvent())));
check('its picture is public', (await send('GET', `/public/site-image/${added.data.id}`)).status === 200);
check('event removed', (await send('DELETE', `/admin/site/events/${added.data.id}`, admin)).status === 204 && !(await publicEvent()));

// ── Courses ──────────────────────────────────────────────
const teacher = await send('POST', '/teachers', admin, { fullName: `Private Teacher ${tag}`, email: `p-${tag}@example.test`, bio: 'Private bio' });
const course = await send('POST', '/courses', admin, { slug: `site-${tag}`, titleEn: `Site ${tag}`, status: 'PUBLISHED', teacherId: teacher.data?.id });
check('course published', course.status === 201, JSON.stringify(course.body));
const shown = await send('GET', `/public/courses/site-${tag}`);
check('public course page works', shown.status === 200 && shown.data?.titleEn === `Site ${tag}`, JSON.stringify(shown.body));
check('a teacher who is not public is not named on the course', !JSON.stringify(shown.body).includes(`Private Teacher ${tag}`) && !JSON.stringify((await send('GET', '/public/courses')).body).includes(`Private Teacher ${tag}`));
check('internal course columns stay private', !['teacherId', 'status', 'createdAt', 'prerequisiteId'].some((k) => k in (shown.data ?? {})));
const cover = new FormData(); cover.set('file', new Blob([Buffer.from('not a picture')], { type: 'image/png' }), 'c.png');
const badCover = await send('POST', `/courses/${course.data?.id}/images/cover`, admin, cover);
check('fake course picture refused', badCover.status === 400, `${badCover.status} ${JSON.stringify(badCover.body)}`);
const res = new FormData(); res.set('titleEn', `Fake ${tag}`); res.set('file', new Blob([Buffer.from('<html>')], { type: 'application/pdf' }), 'a.pdf');
check('fake PDF resource refused', (await send('POST', '/resources', admin, res)).code === 'FILE_CONTENT_MISMATCH');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
