// Certificates (manual issue, public verify, scoped revoke) and the subscriptions list. Test-owned student only.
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
const [admin, parent, accountant] = await Promise.all(['admin@dev.skh.local', 'parent@dev.skh.local', 'accountant@dev.skh.local'].map(login));
const tag = Date.now().toString(36).toUpperCase().slice(-5);
const branchId = (await call('GET', '/students?pageSize=1', admin)).body.data[0].branchId;
const app = await call('POST', '/students/apply', null, { branchId, fullNameEn: `Cert Test ${tag}`, dateOfBirth: '2011-05-05', guardian: { fullName: 'Cert Parent', phone: `07${Math.floor(10000000 + Math.random() * 89999999)}`, relation: 'FATHER' }, consentDataProcessing: true });
const sid = app.body.data.id;

check('cannot issue to an applicant', (await call('POST', '/admin/certificates', admin, { studentId: sid, type: 'ACHIEVEMENT', titleEn: 'Too early' })).body?.error?.code === 'STUDENT_NOT_ACTIVE');
await call('POST', `/students/${sid}/approve`, admin);
check('parent cannot issue', (await call('POST', '/admin/certificates', parent, { studentId: sid, type: 'ACHIEVEMENT', titleEn: 'Nope' })).status === 403);
check('course completion cannot be issued by hand', (await call('POST', '/admin/certificates', admin, { studentId: sid, type: 'COURSE_COMPLETION', titleEn: 'Fake course' })).status === 400);
const is = await call('POST', '/admin/certificates', admin, { studentId: sid, type: 'ACHIEVEMENT', titleEn: `Maths Olympiad ${tag}`, titleSi: 'ගණිත ඔලිම්පියාඩ්' });
check('admin issues an achievement certificate', is.status === 201 && /^CERT-\d{4}-\d{6}$/.test(is.body.data.number), is.raw);
const v1 = await call('GET', `/public/certificates/${is.body.data.verifyCode}`, null);
check('public verification shows valid', v1.status === 200 && v1.body.data.valid === true && v1.body.data.studentName === `Cert Test ${tag}`);
check('public verification discloses no ids/contacts', !('studentId' in v1.body.data) && !v1.raw.includes('phone') && !v1.raw.includes(sid));
const list = await call('GET', `/admin/certificates?q=Cert Test ${tag}`, admin);
check('listed for staff', list.body.data.length === 1 && list.body.data[0].student.studentNo);
check('parent cannot list certificates', (await call('GET', '/admin/certificates', parent)).status === 403);
check('revoke needs a reason', (await call('POST', `/certificates/${is.body.data.id}/revoke`, admin, { reason: 'no' })).status === 400);
check('admin revokes', (await call('POST', `/certificates/${is.body.data.id}/revoke`, admin, { reason: `Issued in error ${tag}` })).status === 200);
check('second revoke refused', (await call('POST', `/certificates/${is.body.data.id}/revoke`, admin, { reason: 'again please' })).status === 409);
check('public verification shows revoked', (await call('GET', `/public/certificates/${is.body.data.verifyCode}`, null)).body.data.valid === false);
check('filter revoked', (await call('GET', `/admin/certificates?q=Cert Test ${tag}&status=valid`, admin)).body.data.length === 0);
check('revoke of unknown certificate is 404', (await call('POST', '/certificates/00000000-0000-4000-8000-000000000000/revoke', admin, { reason: 'does not exist' })).status === 404);

const subs = await call('GET', '/admin/subscriptions?pageSize=5', accountant);
check('accountant lists subscriptions with status counts', subs.status === 200 && typeof subs.body.meta.counts === 'object', subs.raw.slice(0, 200));
check('parent cannot list all subscriptions', (await call('GET', '/admin/subscriptions', parent)).status === 403);
check('invalid status filter rejected', (await call('GET', '/admin/subscriptions?status=FREE', accountant)).status === 400);

// Subscription start → list → cancel, on the test-owned student.
const teacher = await login('teacher@dev.skh.local');
let pkgs = (await call('GET', '/packages', null)).body.data;
if (!pkgs?.length) {
  // Test-owned fixture: the seed does not create packages.
  const tag = Date.now().toString(36).toUpperCase().slice(-6);
  const made = await call('POST', '/finance/packages', accountant, { code: `REC${tag}`, nameEn: 'Records test package', type: 'SINGLE_COURSE', price: 50000, durationDays: 30, courseIds: [] });
  check('test package created', made.status === 201, JSON.stringify(made.body));
  pkgs = (await call('GET', '/packages', null)).body.data;
}
if (!pkgs?.length) { check('an active package exists for the subscription workflow', false, 'no active packages seeded'); }
else {
  const pkgId = pkgs[0].id;
  check('teacher cannot start a subscription', (await call('POST', `/students/${sid}/subscriptions`, teacher, { packageId: pkgId })).status === 403);
  check('unknown student is 404', (await call('POST', '/students/00000000-0000-4000-8000-000000000000/subscriptions', accountant, { packageId: pkgId })).status === 404);
  const st = await call('POST', `/students/${sid}/subscriptions`, accountant, { packageId: pkgId });
  const subId = st.body?.data?.id;
  check('accountant starts a subscription (pending invoice)', [200, 201].includes(st.status) && subId && st.body.data.status === 'PENDING', st.raw.slice(0, 300));
  const again = await call('POST', `/students/${sid}/subscriptions`, accountant, { packageId: pkgId });
  check('repeat start reuses the unpaid invoice', again.body?.data?.id === subId, again.raw.slice(0, 200));
  const listed = await call('GET', `/admin/subscriptions?q=Cert Test ${tag}`, accountant);
  check('new subscription listed with student and invoice', listed.body.data.length === 1 && listed.body.data[0].id === subId && listed.body.data[0].invoice?.number, listed.raw.slice(0, 300));
  check('parent of another family cannot cancel', [403, 404].includes((await call('POST', `/subscriptions/${subId}/cancel`, parent, { reason: 'not my child' })).status));
  check('teacher cannot cancel', (await call('POST', `/subscriptions/${subId}/cancel`, teacher, { reason: 'not allowed' })).status === 403);
  check('cancel needs a reason', (await call('POST', `/subscriptions/${subId}/cancel`, accountant, { reason: 'x' })).status === 400);
  const cx = await call('POST', `/subscriptions/${subId}/cancel`, accountant, { reason: `E2E cancel ${tag}` });
  check('accountant cancels', cx.status === 200 && cx.body.data.status === 'CANCELLED' && cx.body.data.autoRenew === false, cx.raw.slice(0, 200));
  check('second cancel refused', (await call('POST', `/subscriptions/${subId}/cancel`, accountant, { reason: 'again please' })).body?.error?.code === 'SUBSCRIPTION_NOT_ACTIVE');
  check('cancelled filter finds it', (await call('GET', `/admin/subscriptions?q=Cert Test ${tag}&status=CANCELLED`, accountant)).body.data.length === 1);
  const au = await call('GET', `/admin/audit?action=subscription.cancelled&q=${subId}`, admin);
  check('cancellation audited with reason', JSON.stringify(au.body.data).includes(`E2E cancel ${tag}`), au.raw.slice(0, 300));
  check('cancel of unknown subscription is 404', (await call('POST', '/subscriptions/00000000-0000-4000-8000-000000000000/cancel', accountant, { reason: 'does not exist' })).status === 404);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
