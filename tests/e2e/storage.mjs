// Object storage E2E (needs a LOCAL S3-compatible server: E2E_S3_ENDPOINT=http://127.0.0.1:5055, e.g. moto_server).
// Direct multipart upload with presigned part URLs, resume after interruption, server-side verification,
// private playback with HTTP Range, permissions, abort. Skips (passes) when no local S3 server is configured.
import { isolatedApi } from './_guard.mjs';
const API = await isolatedApi();
const ORIGIN = API.replace(/\/api\/v1$/, '');
let pass = 0, fail = 0;
const check = (n, c, x = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`); };
const S3 = process.env.E2E_S3_ENDPOINT;
if (!S3) { console.log('SKIP  no local S3 server (E2E_S3_ENDPOINT); storage suite not run'); console.log('\n0 passed, 0 failed'); process.exit(0); }
await fetch(`${S3}/skh-e2e`, { method: 'PUT' }); // create bucket on the local test server
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, redirect: 'manual', headers: { 'content-type': 'application/json', 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 429) { await new Promise((res) => setTimeout(res, 15000)); return call(method, path, token, body); }
  const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch {} return { status: r.status, body: j, headers: r.headers };
}
const login = async (id) => (await call('POST', '/auth/login', null, { identifier: id, password: 'Shipsara@2026' })).body?.data?.accessToken;
for (let i = 0; i < 30; i++) { try { if ((await fetch(API + '/health/live')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 1000)); }
const [teacher, student, admin, sup] = await Promise.all(['teacher@dev.skh.local', 'SKH-2026-000001', 'admin@dev.skh.local', 'superadmin@dev.skh.local'].map(login));
const ops = (await call('GET', '/admin/storage', admin)).status === 200 ? admin : sup;
const tag = Date.now().toString(36);
const c = await call('POST', '/courses', teacher, { slug: `store-${tag}`, titleEn: 'Storage course', isPublished: true });
const sec = await call('POST', `/courses/${c.body.data.id}/sections`, teacher, { titleEn: 'S1' });
const les = await call('POST', '/lessons', teacher, { sectionId: sec.body.data.id, titleEn: 'Video lesson', sortOrder: 1, isPreview: true });
const lid = les.body.data.id;

// Configuration change invalidates verification: save different settings in Admin → Integrations.
const other = await call('PUT', '/admin/integrations/STORAGE', ops, { provider: 's3', isEnabled: true, isSandbox: false, config: { endpoint: process.env.E2E_S3_ENDPOINT, region: 'us-east-1', bucket: 'skh-e2e-other', forcePathStyle: 'true' }, secrets: { accessKeyId: 'db-key-id', secretAccessKey: 'db-secret-value-123' } });
check('storage settings saved', other.status === 200, JSON.stringify(other.body));
check('saved secret is masked, never returned', other.body?.data?.secrets?.secretAccessKey === '••••-123' && !JSON.stringify(other.body).includes('db-secret-value-123'));
check('uploads disabled until the connection test passes', (await call('POST', `/lessons/${lid}/video/uploads`, teacher, { fileName: 'a.mp4', size: 1000, mimeType: 'video/mp4' })).status === 503);
let st0 = await call('GET', '/admin/storage', ops);
check('changed configuration is not verified', st0.status === 200 && st0.body.data.configured === true && st0.body.data.bucket === 'skh-e2e-other' && st0.body.data.verified === false, JSON.stringify(st0.body));
check('invalid endpoint rejected on save', (await call('PUT', '/admin/integrations/STORAGE', ops, { provider: 'r2', isEnabled: true, isSandbox: false, config: { endpoint: 'https://evil.example.com', bucket: 'b-1' }, secrets: {} })).status === 400);
// Disable the database settings: the environment settings apply again and must be tested again.
check('database settings disabled', (await call('PUT', '/admin/integrations/STORAGE', ops, { provider: 's3', isEnabled: false, isSandbox: false, config: {}, secrets: {} })).status === 200);
check('teacher cannot read storage status', (await call('GET', '/admin/storage', teacher)).status === 403);
const tst = await call('POST', '/admin/integrations/STORAGE/test', ops);
console.log('storage test steps', JSON.stringify(tst.body?.data?.steps));
check('connection test passes (write, read, range, signed range, tampered + expired links refused, private, multipart, CORS, delete)', tst.status === 200 && tst.body.data.ok === true, JSON.stringify(tst.body));
check('connection test checked tampered and expired links', ['signature', 'expiry'].every((n) => tst.body.data.steps?.some((x) => x.step === n && x.ok)));
check('test result never contains secrets', !JSON.stringify(tst.body).includes(process.env.E2E_S3_SECRET));
st0 = await call('GET', '/admin/storage', ops);
check('storage verified, uploads enabled, usage reported', st0.body.data.verified === true && st0.body.data.uploadsEnabled === true && st0.body.data.usage && typeof st0.body.data.usage.videos.bytes === 'number', JSON.stringify(st0.body));
check('health check left nothing behind', st0.body.data.usage.other.count === 0, JSON.stringify(st0.body.data.usage));
const MB = 1024 * 1024; const size = 16 * MB + 12345; // two parts
const data = new Uint8Array(size); for (let i = 0; i < size; i++) data[i] = (i * 31 + 7) & 255;
check('student cannot start upload', (await call('POST', `/lessons/${lid}/video/uploads`, student, { fileName: 'a.mp4', size, mimeType: 'video/mp4' })).status === 403);
check('non-video type rejected', (await call('POST', `/lessons/${lid}/video/uploads`, teacher, { fileName: 'a.html', size, mimeType: 'text/html' })).status === 400);
check('oversize rejected', (await call('POST', `/lessons/${lid}/video/uploads`, teacher, { fileName: 'a.mp4', size: 3 * 1024 ** 3, mimeType: 'video/mp4' })).status === 413);
const st = await call('POST', `/lessons/${lid}/video/uploads`, teacher, { fileName: 'lesson.mp4', size, mimeType: 'video/mp4' });
check('upload started', st.status === 201 && st.body.data.partCount === 2, JSON.stringify(st.body));
const { assetId, partSize } = st.body.data;
const put = async (n) => {
  const s = await call('POST', `/video-uploads/${assetId}/parts`, teacher, { partNumbers: [n] });
  const r = await fetch(s.body.data.urls[0].url, { method: 'PUT', body: data.slice((n - 1) * partSize, Math.min(size, n * partSize)) });
  return r.status;
};
check('part 1 uploaded directly to storage (not via API)', (await put(1)) === 200);
check('completing early refused', (await call('POST', `/video-uploads/${assetId}/complete`, teacher)).status === 409);
// "Interruption": a fresh client asks which parts are already stored, then resumes.
const resume = await call('POST', `/video-uploads/${assetId}/parts`, teacher, { partNumbers: [2] });
check('resume reports stored parts', resume.body.data.uploaded.length === 1 && resume.body.data.uploaded[0].partNumber === 1, JSON.stringify(resume.body));
check('presigned URL holds no long-term secret', !resume.body.data.urls[0].url.includes(process.env.E2E_S3_SECRET));
check('student cannot sign parts', (await call('POST', `/video-uploads/${assetId}/parts`, student, { partNumbers: [2] })).status === 403);
check('part out of range refused', (await call('POST', `/video-uploads/${assetId}/parts`, teacher, { partNumbers: [3] })).status === 400);
check('part 2 uploaded', (await put(2)) === 200);
const done = await call('POST', `/video-uploads/${assetId}/complete`, teacher);
check('upload completed and verified', done.status === 201 && done.body.data.sizeBytes === size, JSON.stringify(done.body));

const view = await call('GET', `/lessons/${lid}`, student); if (!view.body?.data) console.log('lesson view', view.status, JSON.stringify(view.body));
const vurl = ORIGIN + view.body.data.videoUrl;
const r1 = await fetch(vurl, { redirect: 'manual' });
check('stream redirects to short-lived private URL', r1.status === 302 && /X-Amz-Expires=120/.test(r1.headers.get('location') ?? ''), `${r1.status}`);
const rg = await fetch(r1.headers.get('location'), { headers: { range: `bytes=${16 * MB - 2}-${16 * MB + 1}` } });
const got = new Uint8Array(await rg.arrayBuffer());
const exp = data.slice(16 * MB - 2, 16 * MB + 2);
check('Range request returns 206 with exact bytes across part boundary', rg.status === 206 && got.length === 4 && got.every((b, i) => b === exp[i]), `${rg.status} ${got.length}`);
check('tampered stream token rejected', (await fetch(vurl.slice(0, -2) + 'xx', { redirect: 'manual' })).status === 403);

const loc = new URL(r1.headers.get('location'));
const sig = loc.searchParams.get('X-Amz-Signature'); loc.searchParams.set('X-Amz-Signature', (sig[0] === 'a' ? 'b' : 'a') + sig.slice(1));
check('tampered presigned URL refused by storage', (await fetch(loc)).status === 403);
const noAuth = await fetch(`${API}/lessons/${lid}`);
check('lesson (and video link) requires sign-in', noAuth.status === 401);
// Paid, non-preview lesson: a student without enrollment/subscription gets no video link at all.
const paidSec = await call('POST', `/courses/${c.body.data.id}/sections`, teacher, { titleEn: 'Paid' });
const paid = await call('POST', '/lessons', teacher, { sectionId: paidSec.body.data.id, titleEn: 'Members only', sortOrder: 2 });
const stP = await call('POST', `/lessons/${paid.body.data.id}/video/uploads`, teacher, { fileName: 'p.mp4', size: 2048, mimeType: 'video/mp4' });
const sP = await call('POST', `/video-uploads/${stP.body.data.assetId}/parts`, teacher, { partNumbers: [1] });
await fetch(sP.body.data.urls[0].url, { method: 'PUT', body: new Uint8Array(2048) });
check('paid lesson video uploaded', (await call('POST', `/video-uploads/${stP.body.data.assetId}/complete`, teacher)).status === 201);
const deny = await call('GET', `/lessons/${paid.body.data.id}`, student);
check('student without paid access gets no video link', deny.status === 403 && !JSON.stringify(deny.body).includes('media/stream'), `${deny.status}`);
// Second upload that is abandoned and aborted.
const st2 = await call('POST', `/lessons/${lid}/video/uploads`, teacher, { fileName: 'b.mp4', size: 1000, mimeType: 'video/mp4' });
check('abort upload', (await call('DELETE', `/video-uploads/${st2.body.data.assetId}`, teacher)).status === 204);
check('aborted upload gone', (await call('POST', `/video-uploads/${st2.body.data.assetId}/complete`, teacher)).status === 404);
// Delete through media management removes the object.
const med = await call('GET', '/media/manage', admin);
check('media list shows the asset', med.status === 200 && med.body.data.some((m) => m.id === assetId));
check('media delete', (await call('DELETE', `/media/${assetId}`, admin)).status === 204);
check('lesson no longer has video', (await call('GET', `/lessons/${lid}`, student)).body?.data?.videoUrl === null);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
