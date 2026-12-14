// Money, sign-in and dashboard rules found by the review: refunds, packages with courses, lockout, device sign-out,
// two-step reset, who may see the institute dashboard, and figures after refunds.
import { createRequire } from 'node:module';
import { inviteTokenFor } from './_fixtures.mjs';
import { isolatedApi } from './_guard.mjs';
import { totp } from '../../apps/api/src/modules/auth/totp.ts';
const API = await isolatedApi();
// isolatedApi() proved this run owns its database, so rows the API cannot create (courses, provider results) may be added here.
const { PrismaClient } = createRequire(new URL('../../packages/database/package.json', import.meta.url))('@prisma/client');
const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
let pass = 0, fail = 0;
const check = (n, c, x = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 429) { await sleep(15000); return call(method, path, token, body); }
  const raw = await r.text(); return { status: r.status, body: raw ? JSON.parse(raw) : null, raw };
}
const signIn = (identifier, password = 'Shipsara@2026', mfaCode) => call('POST', '/auth/login', null, { identifier, password, ...(mfaCode ? { mfaCode } : {}) });
const login = async (id) => (await signIn(id.includes('-') ? id : `${id}@dev.skh.local`)).body.data.accessToken;
const [sup, admin, manager, accountant, reception, teacher, student] = await Promise.all(['superadmin', 'admin', 'manager', 'accountant', 'reception', 'teacher', 'SKH-2026-000001'].map(login));
const tag = Math.random().toString(36).slice(2, 8).toUpperCase();
const pw = 'StaffPass12345';
const sid = (await call('GET', '/students?q=SKH-2026-000001', admin)).body.data[0].id;
async function staff(name, roleKey, branchId) {
  const email = `e2e-${name}-${tag.toLowerCase()}@dev.skh.local`;
  const r = await call('POST', '/admin/users', admin, { displayName: `E2E ${name} ${tag}`, email, roleKey, branchId });
  const acc = await call('POST', '/auth/invitation/accept', null, { token: await inviteTokenFor(email), password: pw });
  return { id: r.body.data.id, email, token: acc.body.data.accessToken, refresh: acc.body.data.refreshToken };
}
const cash = async (amount, invoiceId) => (await call('POST', '/finance/payments', reception, { studentId: sid, method: 'CASH', amount, invoiceId })).body.data;
const invoice = async (amount, dueDate) => (await call('POST', '/finance/invoices', reception, { studentId: sid, dueDate, items: [{ description: 'Hardening money', quantity: 1, unitPrice: amount }] })).body.data;
const getInvoice = async (id) => (await call('GET', `/finance/invoices/${id}`, admin)).body.data;
async function refund(paymentId, amount) {
  const rq = await call('POST', `/finance/payments/${paymentId}/refunds`, accountant, { amount, reason: 'Hardening refund' });
  return call('POST', `/finance/refunds/${rq.body.data.id}/approve`, admin);
}

// ── Packages carry courses, and switched-off packages stay manageable ──
const slug = `money-${tag.toLowerCase()}`;
const course = await db.course.create({ data: { slug, titleEn: `Money course ${tag}`, status: 'PUBLISHED', isPublished: true } });
const opts = await call('GET', '/finance/package-courses', accountant);
check('accountant can list courses for a package', opts.status === 200 && opts.body.data.some((c) => c.id === course.id), opts.raw.slice(0, 200));
const pkgBody = (n) => ({ code: `M${n}${tag}`, nameEn: `Money package ${n}`, type: 'LIFETIME', price: 600000, courseIds: [course.id] });
const pk = (await call('POST', '/finance/packages', accountant, pkgBody(1))).body.data;
const pk2 = (await call('POST', '/finance/packages', accountant, pkgBody(2))).body.data;
const off = (await call('POST', '/finance/packages', accountant, { ...pkgBody(3), isActive: false })).body.data;
const managed = await call('GET', '/finance/packages', accountant);
check('management list shows a switched-off package', managed.status === 200 && managed.body.data.some((p) => p.id === off.id), managed.raw.slice(0, 200));
check('management list shows the courses', managed.body.data?.find((p) => p.id === pk.id)?.items[0]?.course.id === course.id);
check('public list hides a switched-off package', !(await call('GET', '/packages', null)).body.data.some((p) => p.id === off.id));
check('reception cannot open the management list', (await call('GET', '/finance/packages', reception)).status === 403);

const entitled = async () => (await call('GET', `/courses/${slug}/learn`, student)).body.data.entitled;
const subscribe = async (packageId) => (await call('POST', `/students/${sid}/subscriptions`, accountant, { packageId })).body.data;
const subStatus = async (id) => (await db.subscription.findUnique({ where: { id } })).status;

// ── Refunding money kept as credit leaves the paid package alone ──
const s1 = await subscribe(pk.id);
const over = await cash(1000000, s1.invoice.id);
check('paying opens the course', await entitled());
check('refund of the credit approved', (await refund(over.id, 400000)).status === 200);
const i1 = await getInvoice(s1.invoice.id);
check('invoice stays fully paid', i1.status === 'PAID' && i1.paidAmount === 600000, JSON.stringify([i1.status, i1.paidAmount]));
check('subscription and access stay', (await subStatus(s1.id)) === 'ACTIVE' && await entitled());
check('refunding the rest closes the package', (await refund(over.id, 600000)).status === 200 && (await subStatus(s1.id)) === 'REFUNDED' && !(await entitled()));
check('the payment is reversed once all of it is refunded', (await db.payment.findUnique({ where: { id: over.id } })).status === 'REVERSED');

// Two refunds of one payment approved together: each takes its own share.
const mixInv = await invoice(60000);
const mix = await cash(100000, mixInv.id);
const rqs = [];
for (const amount of [40000, 20000]) rqs.push((await call('POST', `/finance/payments/${mix.id}/refunds`, accountant, { amount, reason: 'Two at once' })).body.data.id);
const both = await Promise.all(rqs.map((id) => call('POST', `/finance/refunds/${id}/approve`, admin)));
const mixed = await getInvoice(mixInv.id);
check('two refunds at once: only the part beyond the credit comes off the invoice', both.every((r) => r.status === 200) && mixed.paidAmount === 40000, JSON.stringify([both.map((r) => r.status), mixed.paidAmount]));

// ── Cancel first, refund afterwards ──
const s2 = await subscribe(pk2.id);
const full = await cash(600000, s2.invoice.id);
check('cancelled', (await call('POST', `/subscriptions/${s2.id}/cancel`, accountant, { reason: 'Family is leaving' })).status === 200);
check('a cancelled package keeps its paid access', await entitled());
check('refund after cancelling approved', (await refund(full.id, 600000)).status === 200);
check('refund removes the access of a cancelled package', (await subStatus(s2.id)) === 'REFUNDED' && !(await entitled()));

// ── Refunds and payments lock invoices in the same order (due date first) ──
let first, second;
for (let i = 0; i < 40 && !(first && second.id < first.id); i++) { first = await invoice(20000, '2031-01-01'); second = await invoice(20000, '2031-02-01'); }
const wide = await db.payment.create({ data: { studentId: sid, method: 'CASH', status: 'COMPLETED', amount: 40000, allocations: { create: [{ invoiceId: first.id, amount: 20000 }, { invoiceId: second.id, amount: 20000 }] } } });
await db.invoice.updateMany({ where: { id: { in: [first.id, second.id] } }, data: { paidAmount: 20000, status: 'PAID' } });
const wideRq = (await call('POST', `/finance/payments/${wide.id}/refunds`, accountant, { amount: 10000, reason: 'Lock order' })).body.data.id;
let approving; let free = false;
await db.$transaction(async (tx) => {
  await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${first.id} FOR UPDATE`;
  approving = call('POST', `/finance/refunds/${wideRq}/approve`, admin);
  // Wait until the approval is really blocked behind us, then look at the second invoice.
  for (let i = 0; i < 50; i++) {
    const [{ n }] = await db.$queryRaw`SELECT count(*)::int AS n FROM pg_locks WHERE NOT granted AND database IS NOT DISTINCT FROM database AND pid IN (SELECT pid FROM pg_stat_activity WHERE datname = current_database())`;
    const [{ w }] = await db.$queryRaw`SELECT count(*)::int AS w FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    if (n || w) break;
    await sleep(100);
  }
  free = (await db.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${second.id} FOR UPDATE SKIP LOCKED`).length === 1;
}, { timeout: 15000 });
check('a waiting refund does not hold a later invoice', second.id < first.id && free);
check('the refund then completes', (await approving).status === 200);

// ── Figures after refunds ──
const figures = async () => { const [d, f] = await Promise.all([call('GET', '/admin/dashboard', admin), call('GET', '/finance/summary', admin)]); return { d: d.body.data, f: f.body.data }; };
const before = await figures();
const part = await cash(1000000, (await invoice(1000000)).id);
const mid = await figures();
check('income counts a payment', mid.d.finance.incomeThisMonth - before.d.finance.incomeThisMonth === 1000000 && mid.f.collectedToday - before.f.collectedToday === 1000000);
await refund(part.id, 800000);
const after = await figures();
check('income this month is net of a partial refund', after.d.finance.incomeThisMonth - before.d.finance.incomeThisMonth === 200000, String(after.d.finance.incomeThisMonth - before.d.finance.incomeThisMonth));
check('collected today is net too, also by method', after.f.collectedToday - before.f.collectedToday === 200000 && after.f.byMethod.CASH - before.f.byMethod.CASH === 200000);
check('outstanding grows by the refunded part', after.d.finance.outstanding.amount - before.d.finance.outstanding.amount === 800000);
check('active subscriptions match the database', after.d.finance.activeSubscriptions === await db.subscription.count({ where: { status: { in: ['ACTIVE', 'GRACE_PERIOD'] } } }));

// ── Dashboard: who sees what ──
const branch = (await call('POST', '/academics/branches', sup, { code: `M-${tag}`, name: `Money ${tag}` })).body.data.id;
check('teacher cannot open the institute dashboard', (await call('GET', '/admin/dashboard', teacher)).status === 403);
const assistant = await staff('assistant', 'ASSISTANT_TEACHER');
check('assistant teacher cannot either', (await call('GET', '/admin/dashboard', assistant.token)).status === 403);
const waiting = await call('POST', `/finance/payments/${part.id}/refunds`, accountant, { amount: 1000, reason: 'Left waiting' });
const branchAdmin = await staff('branchadmin', 'INSTITUTE_ADMIN', branch);
const own = (await call('GET', '/finance/summary', branchAdmin.token)).body.data;
check('refund request count follows the branch', waiting.status === 201 && own.refundRequests === 0 && (await figures()).f.refundRequests > 0, String(own.refundRequests));

const d0 = (await figures()).d;
const note = await db.notification.create({ data: { event: 'E2E_MONEY', category: 'SYSTEM', title: 'x', body: 'x', deliveries: { create: [
  ...['SENT', 'DELIVERED', 'FAILED', 'SKIPPED'].map((status) => ({ channel: 'EMAIL', target: `private-${tag}@dev.skh.local`, status, body: 'x' })),
  { channel: 'EMAIL', target: 'old@dev.skh.local', status: 'FAILED', body: 'x', createdAt: new Date(Date.now() - 25 * 3600_000) },
] } } });
const d1 = (await figures()).d;
check('messages of the last 24 hours are counted', d1.deliveries24h.sent - d0.deliveries24h.sent === 2 && d1.deliveries24h.failed - d0.deliveries24h.failed === 1 && typeof d1.deliveries24h.queued === 'number', JSON.stringify([d0.deliveries24h, d1.deliveries24h]));
check('a skipped message is not called sent', d1.deliveries24h.notSent - d0.deliveries24h.notSent >= 1);
const bd = (await call('GET', '/admin/dashboard', branchAdmin.token)).body.data;
check('message delivery is hidden from staff of one branch', bd.deliveries24h === null && bd.deliveries.length === 0 && bd.failedDeliveries.length === 0, JSON.stringify(bd.deliveries24h));
check('their finance figures are their branch only', bd.finance.incomeThisMonth === 0 && bd.finance.outstanding.amount === 0 && bd.finance.activeSubscriptions === 0);
await db.notification.delete({ where: { id: note.id } });

const ac = (await call('GET', '/admin/dashboard', accountant)).body.data;
check('accountant sees finance, not messages or system state', !!ac.finance && ac.deliveries24h === null && ac.system === null);
const rd = (await call('GET', '/admin/dashboard', reception)).body.data;
check('reception sees no finance, messages or system state', rd.finance === null && rd.deliveries24h === null && rd.system === null);
check('branch manager sees no system state', (await call('GET', '/admin/dashboard', manager)).body.data.system === null);
check('administrator sees database and worker, not backups', d1.system.database.status === 'UP' && d1.system.worker.status === 'RUNNING' && d1.system.backup === null, JSON.stringify(d1.system));
const backupId = `e2e-${tag}`; const at = new Date(Date.now() + 1000);
await db.auditLog.createMany({ data: [{ action: 'backup.completed', resource: 'Backup', resourceId: backupId, createdAt: at }, { action: 'backup.stored_remote', resource: 'Backup', resourceId: backupId, createdAt: at }] });
const b1 = (await call('GET', '/admin/dashboard', sup)).body.data.system.backup;
check('super admin sees the newest backup', b1.at === at.toISOString() && b1.storedRemote === true, JSON.stringify(b1));
await db.auditLog.create({ data: { action: 'backup.deleted', resource: 'Backup', resourceId: backupId } });
check('a deleted backup is not shown', (await call('GET', '/admin/dashboard', sup)).body.data.system.backup.at !== at.toISOString());

// ── Signing out one device leaves the others alone ──
const u = await staff('devices', 'RECEPTIONIST');
const phone = (await signIn(u.email, pw)).body.data;
check('another device is signed out', (await call('POST', '/auth/logout', phone.accessToken)).status === 204);
const dead = await call('POST', '/auth/refresh', null, { refreshToken: phone.refreshToken });
check('its token is refused', dead.status === 401 && dead.body.error.code === 'SESSION_INVALID', dead.raw);
const alive = await call('POST', '/auth/refresh', null, { refreshToken: u.refresh });
check('the first device stays signed in', alive.status === 200, alive.raw);

// ── Two-step verification can be reset for someone who lost the phone ──
const ut = alive.body.data?.accessToken ?? u.token;
const secret = (await call('POST', '/auth/mfa/setup', ut, { password: pw })).body.data.secret;
check('two-step verification on', (await call('POST', '/auth/mfa/enable', ut, { code: totp(secret) })).status === 204);
check('reception cannot reset it', (await call('POST', `/admin/users/${u.id}/mfa/reset`, reception)).status === 403);
check('nobody resets their own', (await call('POST', `/admin/users/${u.id}/mfa/reset`, admin)).status === 204 && (await call('POST', `/admin/users/${(await call('GET', '/auth/me', admin)).body.data.id}/mfa/reset`, admin)).status === 400);
const back = await signIn(u.email, pw);
check('the user signs in with the password alone', back.status === 200, back.raw);
check('old sessions are closed', (await call('POST', '/auth/refresh', null, { refreshToken: alive.body.data?.refreshToken ?? u.refresh })).status === 401);
check('resetting twice is refused', (await call('POST', `/admin/users/${u.id}/mfa/reset`, admin)).body.error.code === 'MFA_NOT_ON');
check('the reset is in the audit log', (await call('GET', `/admin/audit?q=${u.id}&pageSize=50`, admin)).body.data.some((x) => x.action === 'user.mfa.reset'));

// ── Guesses sent together are all counted ──
const guesses = await Promise.all(Array.from({ length: 12 }, () => signIn(u.email, 'wrong-password-1')));
const told = guesses.filter((r) => r.body.error.code === 'auth.invalid').length;
check('no more than five of twelve simultaneous guesses are answered', told <= 5, String(told));
check('the account is locked afterwards', (await signIn(u.email, pw)).body?.error?.code === 'auth.locked');
await call('POST', `/admin/users/${u.id}/unlock`, admin);
check('unlocked by an administrator', (await signIn(u.email, pw)).status === 200);

await db.$disconnect();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
