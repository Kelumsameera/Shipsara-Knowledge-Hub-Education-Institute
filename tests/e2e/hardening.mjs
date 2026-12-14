// Access-control and data-integrity rules found by the production audit (docs/AUDIT_REPORT.md).
import { inviteTokenFor, createTeacher } from './_fixtures.mjs';
import { isolatedApi } from './_guard.mjs';
import { totp } from '../../apps/api/src/modules/auth/totp.ts';
const API = await isolatedApi();
let pass = 0, fail = 0;
const check = (n, c, x = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, path, token, body) {
  const form = body instanceof FormData;
  const r = await fetch(API + path, { method, headers: { ...(form ? {} : { 'content-type': 'application/json' }), 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? (form ? body : JSON.stringify(body)) : undefined });
  if (r.status === 429) { await sleep(15000); return call(method, path, token, body); }
  const raw = await r.text(); let json = null; try { json = raw ? JSON.parse(raw) : null; } catch { /* file */ }
  return { status: r.status, body: json, raw };
}
const signIn = (identifier, password = 'Shipsara@2026', mfaCode) => call('POST', '/auth/login', null, { identifier, password, ...(mfaCode ? { mfaCode } : {}) });
const login = async (id) => (await signIn(`${id}@dev.skh.local`)).body.data.accessToken;
const [sup, admin, accountant, reception, parent, teacher] = await Promise.all(['superadmin', 'admin', 'accountant', 'reception', 'parent', 'teacher'].map(login));
const tag = Math.random().toString(36).slice(2, 7).toUpperCase();
const phone = () => `+9477${Math.floor(1000000 + Math.random() * 8999999)}`;
const s1 = (await call('GET', '/students?q=SKH-2026-000001', admin)).body.data[0];
const mainBranch = (await call('GET', `/students/${s1.id}`, sup)).body.data.branch.id;

// ── Branch filters may narrow a scope, never widen it ──
const nb = (await call('POST', '/academics/branches', sup, { code: `H-${tag}`, name: `Hardening ${tag}` })).body.data.id;
const email = `e2e-hard-${tag.toLowerCase()}@dev.skh.local`;
await call('POST', '/admin/users', admin, { displayName: `Other Branch ${tag}`, email, roleKey: 'RECEPTIONIST', branchId: nb });
const other = (await call('POST', '/auth/invitation/accept', null, { token: await inviteTokenFor(email), password: 'StaffPass12345' })).body.data.accessToken;
for (const path of ['/students', '/classes', '/academics/classrooms']) {
  const own = await call('GET', `${path}?branchId=${mainBranch}`, sup);
  check(`${path}: main branch has rows`, own.status === 200 && own.body.meta.total > 0, own.raw.slice(0, 200));
  const r = await call('GET', `${path}?branchId=${mainBranch}`, other);
  check(`${path}: another branch's staff cannot read it with ?branchId`, r.status === 403 || (r.status === 200 && r.body.meta.total === 0), r.raw.slice(0, 200));
}

// ── A parent who is also staff keeps control of their staff login ──
const staffPhone = phone(), staffMail = `e2e-staffparent-${tag.toLowerCase()}@dev.skh.local`;
const staff = await call('POST', '/admin/users', admin, { displayName: `Staff Parent ${tag}`, email: staffMail, phone: staffPhone, roleKey: 'ACCOUNTANT', branchId: mainBranch });
await call('POST', '/auth/invitation/accept', null, { token: await inviteTokenFor(staffPhone) ?? await inviteTokenFor(staffMail), password: 'StaffPass12345' });
const applicant = (extra = {}) => ({ branchId: mainBranch, fullNameEn: `Hardening Child ${Math.random().toString(36).slice(2, 8)}`, dateOfBirth: '2012-03-03', guardian: { fullName: `Staff Parent ${tag}`, phone: phone(), relation: 'MOTHER' }, consentDataProcessing: true, ...extra });
const app = await call('POST', '/students/apply', null, applicant({ guardian: { fullName: `Staff Parent ${tag}`, phone: staffPhone, relation: 'MOTHER' } }));
check('application accepted', app.status === 201, app.raw);
check('application approved', (await call('POST', `/students/${app.body.data.id}/approve`, admin)).status < 300);
const g = (await call('GET', `/admin/guardians?q=${encodeURIComponent(tag)}`, admin)).body.data.find((x) => x.fullName === `Staff Parent ${tag}`);
check('guardian on file', !!g && staff.status === 201);
const take = await call('PATCH', `/admin/guardians/${g.id}`, reception, { email: `attacker-${tag.toLowerCase()}@dev.skh.local` });
check('reception cannot redirect a staff login through the parent record', take.status === 409 && take.body.error.code === 'GUARDIAN_IS_STAFF', take.raw);
check('phone change refused too', (await call('PATCH', `/admin/guardians/${g.id}`, reception, { phone: phone() })).status === 409);
check('other parent details can still be edited', (await call('PATCH', `/admin/guardians/${g.id}`, reception, { address: 'No. 1, Test Road' })).status === 200);

// ── Online applications may only name open, public classes ──
check('unknown class refused', (await call('POST', '/students/apply', null, applicant({ classIds: ['00000000-0000-4000-8000-000000000000'] }))).body?.error?.code === 'CLASS_INVALID');

// ── Learning materials: types and ownership ──
const T2 = await createTeacher(call, admin, tag);
const doc = (name, type) => { const f = new FormData(); f.set('titleEn', `${name} ${tag}`); f.set('file', new Blob([Buffer.from('PK\x03\x04test')], { type }), name); return f; };
const pptx = await call('POST', '/resources', teacher, doc('slides.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'));
check('PowerPoint upload accepted', pptx.status === 201, pptx.raw);
check('Excel upload accepted', (await call('POST', '/resources', teacher, doc('marks.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))).status === 201);
check('web page upload refused', (await call('POST', '/resources', teacher, doc('x.html', 'text/html'))).status === 400);
const rid = pptx.body?.data?.id;
check('owner sees own material', (await call('GET', '/resources/manage', teacher)).body.data.some((r) => r.id === rid));
check('another teacher does not see it', !(await call('GET', '/resources/manage', T2.token)).body.data.some((r) => r.id === rid));
check('another teacher cannot download it', (await call('GET', `/resources/${rid}/download`, T2.token)).status === 403);
check('another teacher cannot delete it', (await call('DELETE', `/resources/${rid}`, T2.token)).status === 403);
check('administrator sees every material', (await call('GET', '/resources/manage', admin)).body.data.some((r) => r.id === rid));
check('owner deletes own material', (await call('DELETE', `/resources/${rid}`, teacher)).status === 204);

// ── Cancelling an unpaid package closes its invoice ──
const pk = await call('POST', '/finance/packages', accountant, { code: `H${tag}`, nameEn: 'Hardening package', nameSi: 'පරීක්ෂණ පැකේජය', type: 'MONTHLY', price: 150000, durationDays: 30 });
const sub = await call('POST', `/students/${s1.id}/subscriptions`, parent, { packageId: pk.body.data.id });
const invId = sub.body.data.invoice.id;
const subId = (await call('GET', `/students/${s1.id}/finance`, parent)).body.data.subscriptions.find((x) => x.status === 'PENDING')?.id;
check('parent cancels a pending package', (await call('POST', `/subscriptions/${subId}/cancel`, parent, { reason: 'Changed our mind' })).status === 200);
check('its invoice is void, not owed', (await call('GET', `/finance/invoices/${invId}`, admin)).body.data.status === 'VOID');
check('cancelling twice refused', (await call('POST', `/subscriptions/${subId}/cancel`, parent, { reason: 'Again please' })).status === 409);

// ── Concurrent refund requests cannot exceed the payment ──
const inv = (await call('POST', '/finance/invoices', reception, { studentId: s1.id, items: [{ description: 'Refund race', quantity: 1, unitPrice: 50000 }] })).body.data;
const pay = (await call('POST', '/finance/payments', reception, { studentId: s1.id, method: 'CASH', amount: 50000, invoiceId: inv.id, idempotencyKey: `hard-${inv.id}` })).body.data;
const race = await Promise.all([1, 2, 3, 4].map(() => call('POST', `/finance/payments/${pay.id}/refunds`, accountant, { amount: 50000, reason: 'Concurrent request' })));
check('only one of four simultaneous full refunds is accepted', race.filter((r) => r.status === 201).length === 1, race.map((r) => r.status).join());

// ── Approval covers the marks as approved ──
const enrolled = (await call('GET', `/classes?pageSize=100&mine=true`, teacher)).body.data;
let cls, stu;
for (const c of enrolled) { const r = (await call('GET', `/classes/${c.id}/roster`, teacher)).body.data?.find((x) => x.status === 'ACTIVE'); if (r) { cls = c; stu = r.student.id; break; } }
const ex = (await call('POST', '/exams', teacher, { titleEn: `Hardening exam ${tag}`, classId: cls.id, type: 'TERM_TEST', isOnline: false })).body.data;
check('physical exam created', !!ex?.id);
await call('PUT', `/exams/${ex.id}/results`, teacher, { totalMarks: 100, rows: [{ studentId: stu, marks: 40 }] });
await call('POST', `/exams/${ex.id}/compute`, teacher);
check('results approved', (await call('POST', `/exams/${ex.id}/approve`, admin)).status === 200);
check('marks changed after approval', (await call('PUT', `/exams/${ex.id}/results`, teacher, { rows: [{ studentId: stu, marks: 99 }] })).status === 200);
const pub = await call('POST', `/exams/${ex.id}/publish`, admin);
check('changed marks need a new approval before publishing', pub.status === 409 && pub.body.error.code === 'NOT_APPROVED', pub.raw);

// ── Two-step login ──
const me = `e2e-teacher-${tag.toLowerCase()}@dev.skh.local`, pw = 'TeacherPass123';
check('setup needs the password', (await call('POST', '/auth/mfa/setup', T2.token, { password: 'wrong-password' })).status === 400);
const setup = await call('POST', '/auth/mfa/setup', T2.token, { password: pw });
check('setup returns a secret', setup.status === 201 && !!setup.body.data.secret, setup.raw);
const secret = setup.body.data.secret;
check('sign-in unaffected until confirmed', (await signIn(me, pw)).status === 200);
check('enabled with a valid code', (await call('POST', '/auth/mfa/enable', T2.token, { code: totp(secret) })).status === 204);
check('sign-in now asks for a code', (await signIn(me, pw)).body.error.code === 'MFA_REQUIRED');
check('sign-in works with the code', (await signIn(me, pw, totp(secret))).status === 200);
check('setup cannot replace an active secret', (await call('POST', '/auth/mfa/setup', T2.token, { password: pw })).status === 409);
check('turning off needs a code', (await call('POST', '/auth/mfa/disable', T2.token, { password: pw, code: totp(secret) === '000000' ? '111111' : '000000' })).status === 400);
check('turned off with password and code', (await call('POST', '/auth/mfa/disable', T2.token, { password: pw, code: totp(secret) })).status === 204);
check('sign-in is back to one step', (await signIn(me, pw)).status === 200);
await call('POST', '/auth/mfa/setup', T2.token, { password: pw }).then((r) => call('POST', '/auth/mfa/enable', T2.token, { code: totp(r.body.data.secret) }));
for (let i = 0; i < 5; i++) await signIn(me, pw, '000000');
check('five wrong codes lock the account', (await signIn(me, pw)).body.error.code === 'auth.locked');

// ── Visitor address: unsigned or forged headers change nothing ──
const forged = await fetch(API + '/health/live', { headers: { 'x-skh-client-ip': `203.0.113.9;${Date.now()};${'a'.repeat(64)}` } });
check('forged visitor address is ignored safely', forged.status === 200);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
