// Email pipeline E2E (development adapter: nothing leaves the machine; DEV_LOGGED rows prove the path ran).
// Covers: applicant confirmation + rejection without an account, contact form (inbox + acknowledgement, honeypot,
// limits), immediate dispatch without the worker, the dashboard summary, retry, and test-email recipient limits.
import { isolatedApi } from './_guard.mjs';
const API = await isolatedApi();
const PW = 'Shipsara@2026';
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${cond ? '' : extra}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); return { status: r.status, body: text ? JSON.parse(text) : null };
}
for (let i = 0; i < 30; i++) { try { if ((await fetch(API + '/health/live')).ok) break; } catch {} await sleep(1000); }
async function login(identifier) {
  const response = await call('POST', '/auth/login', null, { identifier, password: PW });
  const token = response.body?.data?.accessToken;
  if (response.status !== 200 || !token) throw new Error(`Email fixture login failed (HTTP ${response.status}, ${response.body?.error?.code ?? 'unknown'})`);
  return token;
}
const admin = await login('admin@dev.skh.local');
const tag = Date.now().toString(36);
/** The worker is off in this harness: every delivery below must come from the API's immediate dispatch. */
async function deliveriesTo(target, tries = 12, want = null) {
  for (let i = 0; i < tries; i++) {
    const r = await call('GET', '/notifications/deliveries?channel=EMAIL&pageSize=100', admin);
    const rows = (r.body?.data ?? []).filter((d) => d.target === target);
    if (rows.length && (!want || rows.some((d) => d.notification?.event === want)) && rows.every((d) => d.status !== 'QUEUED' && d.status !== 'PROCESSING')) return rows;
    await sleep(1000);
  }
  return (await call('GET', '/notifications/deliveries?channel=EMAIL&pageSize=100', admin)).body?.data?.filter((d) => d.target === target) ?? [];
}

// Applicant without an account
const branchId = (await call('GET', '/public/catalog')).body.data.branches[0].id;
const applicantEmail = `applicant-${tag}@example.test`;
const app = await call('POST', '/students/apply', null, {
  branchId, fullNameEn: `Email Applicant ${tag}`, dateOfBirth: '2012-04-05', email: applicantEmail,
  guardian: { fullName: 'Email Guardian', phone: `07${Math.floor(10000000 + Math.random() * 89999999)}`, relation: 'MOTHER', email: `guardian-${tag}@example.test` }, consentDataProcessing: true,
});
check('application accepted', app.status === 201, JSON.stringify(app.body));
let rows = await deliveriesTo(applicantEmail);
check('applicant confirmation emailed without the worker', rows.some((d) => d.notification?.event === 'REGISTRATION_RECEIVED' && d.status === 'DEV_LOGGED'), JSON.stringify(rows));
check('guardian on the form also confirmed', (await deliveriesTo(`guardian-${tag}@example.test`)).some((d) => d.notification?.event === 'REGISTRATION_RECEIVED'));
check('applicant has no account and no inbox row exposure', rows.every((d) => d.notification?.category === 'ACCOUNT'));
check('applicant still pending approval', (await call('GET', `/students/${app.body.data.id}`, admin)).body?.data?.status === 'APPLICANT');
const rej = await call('POST', `/students/${app.body.data.id}/reject`, admin, { reason: 'internal note not for applicant' });
check('reject', [200, 201, 204].includes(rej.status), JSON.stringify(rej.body));
rows = await deliveriesTo(applicantEmail, 12, 'REGISTRATION_DECLINED');
check('rejection emailed', rows.some((d) => d.notification?.event === 'REGISTRATION_DECLINED'), JSON.stringify(rows));

// Contact form
const sender = `visitor-${tag}@example.test`;
check('contact form accepted', (await call('POST', '/public/contact', null, { name: 'Visitor Test', email: sender, message: 'Hello, what are the class times?' })).status === 202);
rows = await deliveriesTo(sender);
check('sender gets acknowledgement only', rows.length === 1 && rows[0].notification?.event === 'CONTACT_ACK', JSON.stringify(rows));
check('invalid email rejected', (await call('POST', '/public/contact', null, { name: 'Bad', email: 'not-an-email', message: 'hello there' })).status === 400);
const bot = `bot-${tag}@example.test`;
const hp = await call('POST', '/public/contact', null, { name: 'Bot', email: bot, message: 'spam spam', website: 'x' });
check('honeypot accepted silently', hp.status === 202, JSON.stringify([hp.status, hp.body]));
await sleep(2500);
check('honeypot sends nothing', (await deliveriesTo(bot, 1)).length === 0);

// Dashboard
const sum = await call('GET', '/notifications/deliveries/summary?channel=EMAIL', admin);
check('summary has counts and SMTP status', sum.status === 200 && typeof sum.body.data.total === 'number' && sum.body.data.smtp && 'sandbox' in sum.body.data.smtp, JSON.stringify(sum.body));
check('summary needs permission', (await call('GET', '/notifications/deliveries/summary')).status === 401);
const devRow = rows[0];
check('retry re-queues a not-sent delivery', (await call('POST', `/notifications/deliveries/${devRow.id}/retry`, admin)).status === 200);
check('retry refused when already queued', (await call('POST', `/notifications/deliveries/${devRow.id}/retry`, admin)).status === 409);

// Test email can never target arbitrary addresses
const superAdmin = await login('superadmin@dev.skh.local');
check('institute admin cannot send test email', (await call('POST', '/admin/integrations/SMTP/test-email', admin, { to: 'x@example.test' })).status === 403);
const te = await call('POST', '/admin/integrations/SMTP/test-email', superAdmin, { to: 'stranger@example.test' });
check('test email refuses unrelated recipients', te.status === 400 && ['RECIPIENT_NOT_ALLOWED', 'NOT_CONFIGURED'].includes(te.body?.error?.code), JSON.stringify(te.body));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
