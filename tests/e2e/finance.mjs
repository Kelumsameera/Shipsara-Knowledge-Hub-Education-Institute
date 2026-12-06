// Finance E2E: invoices, cash/bank payments, verification, receipts, PayHere notify, refunds, packages.
// Needs the API running with the LOCAL TEST PayHere values from apps/api/.env (not a real merchant).
import { createHash } from 'node:crypto';
import { isolatedApi } from './_guard.mjs';
const API = await isolatedApi();
const SECRET = process.env.PAYHERE_MERCHANT_SECRET ?? 'local-test-secret-not-real';
let pass = 0, fail = 0;
const check = (n, c, x = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`); };
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 429) { await new Promise((res) => setTimeout(res, 15000)); return call(method, path, token, body); }
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null };
}
const login = async (id) => (await call('POST', '/auth/login', null, { identifier: id, password: 'Shipsara@2026' })).body?.data?.accessToken;
for (let i = 0; i < 30; i++) { try { if ((await fetch(API + '/health/live')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 1000)); }
const [admin, accountant, reception, manager, parent, student, teacher] = await Promise.all(['admin', 'accountant', 'reception', 'manager', 'parent'].map((u) => login(`${u}@dev.skh.local`)).concat([login('SKH-2026-000001'), login('teacher@dev.skh.local')]));
const sid = (await call('GET', '/students?q=SKH-2026-000001', admin)).body.data[0].id;
const md5U = (s) => createHash('md5').update(s).digest('hex').toUpperCase();

// Manual invoice
const inv = await call('POST', '/finance/invoices', reception, { studentId: sid, items: [{ description: 'Registration fee', quantity: 1, unitPrice: 100000, refType: 'REGISTRATION' }, { description: 'Tute pack', quantity: 2, unitPrice: 25000 }], discount: 10000 });
check('reception creates invoice', inv.status === 201 && inv.body.data.total === 140000 && /^INV-\d{4}-\d{6}$/.test(inv.body.data.number), JSON.stringify(inv.body));
const invId = inv.body.data.id;
check('teacher cannot create invoice', (await call('POST', '/finance/invoices', teacher, { studentId: sid, items: [{ description: 'x x', quantity: 1, unitPrice: 1 }] })).status === 403);
check('float amount rejected', (await call('POST', '/finance/invoices', reception, { studentId: sid, items: [{ description: 'x x', quantity: 1, unitPrice: 10.5 }] })).status === 400);
check('parent sees invoice', (await call('GET', `/finance/invoices/${invId}`, parent)).status === 200);
check('teacher cannot see invoice', (await call('GET', `/finance/invoices/${invId}`, teacher)).status === 403);

// Partial cash payment, then bank transfer needing verification
const cash = await call('POST', '/finance/payments', reception, { studentId: sid, method: 'CASH', amount: 40000, invoiceId: invId, idempotencyKey: `cash-${invId}` });
check('cash payment completes with receipt', cash.status === 201 && cash.body.data.status === 'COMPLETED' && /^RCT-/.test(cash.body.data.receiptNo), JSON.stringify(cash.body));
const again = await call('POST', '/finance/payments', reception, { studentId: sid, method: 'CASH', amount: 40000, invoiceId: invId, idempotencyKey: `cash-${invId}` });
check('idempotent retry returns same payment', again.body.data.id === cash.body.data.id);
check('invoice partially paid', (await call('GET', `/finance/invoices/${invId}`, admin)).body.data.status === 'PARTIALLY_PAID');
const bank = await call('POST', '/finance/payments', accountant, { studentId: sid, method: 'BANK_TRANSFER', amount: 50000, invoiceId: invId, reference: `BOC-${invId.slice(0, 8)}` });
check('bank transfer pending verification', bank.body.data.status === 'PENDING_VERIFICATION');
check('same user cannot verify', (await call('POST', `/finance/payments/${bank.body.data.id}/verify`, accountant, { approve: true, invoiceId: invId })).status === 403);
check('reception lacks verify permission', (await call('POST', `/finance/payments/${bank.body.data.id}/verify`, reception, { approve: true })).status === 403);
const ver = await call('POST', `/finance/payments/${bank.body.data.id}/verify`, manager, { approve: true, invoiceId: invId });
check('manager verifies transfer', ver.status === 200 && ver.body.data.status === 'COMPLETED', JSON.stringify(ver.body));
check('duplicate bank reference rejected', (await call('POST', '/finance/payments', accountant, { studentId: sid, method: 'BANK_TRANSFER', amount: 50000, reference: `BOC-${invId.slice(0, 8)}` })).status === 409);

// Remaining 50,000 cents via PayHere
const co = await call('POST', '/payments/payhere/checkout', parent, { invoiceId: invId });
check('parent starts checkout', co.status === 200 && co.body.data.fields.amount === '500.00' && co.body.data.sandbox === true, JSON.stringify(co.body));
const f = co.body.data.fields;
const note = { merchant_id: f.merchant_id, order_id: f.order_id, payment_id: `PH${Date.now()}`, payhere_amount: '500.00', payhere_currency: 'LKR', status_code: '2' };
const post = (b) => fetch(`${API}/payments/payhere/notify`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(b) });
check('forged signature rejected', (await post({ ...note, md5sig: 'ABC' })).status === 403);
const tampered = { ...note, payhere_amount: '1.00' };
const r1 = await (await post({ ...tampered, md5sig: md5U(tampered.merchant_id + tampered.order_id + tampered.payhere_amount + tampered.payhere_currency + tampered.status_code + md5U(SECRET)) })).json();
check('signed but wrong amount not applied', r1.data.outcome === 'amount_mismatch', JSON.stringify(r1));
const sig = md5U(note.merchant_id + note.order_id + note.payhere_amount + note.payhere_currency + note.status_code + md5U(SECRET));
const ok = await (await post({ ...note, md5sig: sig })).json();
check('valid notify completes payment', ok.data.outcome === 'completed', JSON.stringify(ok));
check('replayed notify ignored', (await (await post({ ...note, md5sig: sig })).json()).data.duplicate === true);
const paid = (await call('GET', `/finance/invoices/${invId}`, admin)).body.data;
check('invoice fully paid', paid.status === 'PAID' && paid.paidAmount === 140000, JSON.stringify(paid));
const rc = await call('GET', `/finance/payments/${cash.body.data.id}/receipt`, parent);
check('parent views receipt', rc.status === 200 && rc.body.data.amount === 40000);
const st = await call('GET', `/students/${sid}/finance`, student);
check('student statement', st.status === 200 && Array.isArray(st.body.data.invoices));

// Refund with separation of duties
const rq = await call('POST', `/finance/payments/${cash.body.data.id}/refunds`, reception, { amount: 40000, reason: 'Duplicate cash payment test' });
check('reception cannot request refund', rq.status === 403);
const rq2 = await call('POST', `/finance/payments/${cash.body.data.id}/refunds`, accountant, { amount: 40000, reason: 'Duplicate cash payment test' });
check('accountant requests refund', rq2.status === 201);
check('over-refund blocked', (await call('POST', `/finance/payments/${cash.body.data.id}/refunds`, accountant, { amount: 1, reason: 'too much test' })).status === 400);
check('requester cannot approve own refund', (await call('POST', `/finance/refunds/${rq2.body.data.id}/approve`, accountant)).status === 403);
const ap = await call('POST', `/finance/refunds/${rq2.body.data.id}/approve`, admin);
check('admin approves refund', ap.status === 200 && ap.body.data.status === 'PROCESSED', JSON.stringify(ap.body));
check('invoice back to partially paid', (await call('GET', `/finance/invoices/${invId}`, admin)).body.data.status === 'PARTIALLY_PAID');

// Packages & subscriptions
const code = `PK${Date.now().toString(36).toUpperCase().slice(-6)}`;
const pk = await call('POST', '/finance/packages', accountant, { code, nameEn: 'Monthly online access', nameSi: 'මාසික ඔන්ලයින්', type: 'MONTHLY', price: 150000, durationDays: 30 });
check('accountant creates package', pk.status === 201, JSON.stringify(pk.body));
const dc = await call('POST', '/finance/discounts', accountant, { code: `D${code}`, percentBp: 1000, maxUses: 1 });
check('create discount', dc.status === 201);
const sub = await call('POST', `/students/${sid}/subscriptions`, parent, { packageId: pk.body.data.id, discountCode: `D${code}` });
check('parent subscribes with 10% discount', sub.status === 201 && sub.body.data.status === 'PENDING' && sub.body.data.invoice.total === 135000, JSON.stringify(sub.body));
const pay = await call('POST', '/finance/payments', reception, { studentId: sid, method: 'CASH', amount: 135000, invoiceId: sub.body.data.invoice.id });
check('paying activates subscription', pay.status === 201);
const subs = (await call('GET', `/students/${sid}/finance`, parent)).body.data.subscriptions;
const s = subs.find((x) => x.id === sub.body.data.id);
check('subscription active with end date', s?.status === 'ACTIVE' && !!s.endsAt, JSON.stringify(s));
const sum = await call('GET', '/finance/summary', accountant);
check('finance summary', sum.status === 200 && sum.body.data.collectedToday > 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
