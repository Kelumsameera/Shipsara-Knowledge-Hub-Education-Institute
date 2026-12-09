// Users / roles / audit / guardians administration and privilege-escalation rules.
import { inviteTokenFor } from './_fixtures.mjs';
import { isolatedApi } from './_guard.mjs';
const API = await isolatedApi();
let pass = 0, fail = 0;
const check = (n, c, x = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`); };
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 429) { await new Promise((res) => setTimeout(res, 15000)); return call(method, path, token, body); }
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null };
}
const login = async (id, pw = 'Shipsara@2026') => (await call('POST', '/auth/login', null, { identifier: id, password: pw })).body?.data?.accessToken;
for (let i = 0; i < 40; i++) { try { if ((await fetch(API + '/health/live')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 1000)); }
const [admin, _manager, teacher, parent, reception] = await Promise.all(['admin@dev.skh.local', 'manager@dev.skh.local', 'teacher@dev.skh.local', 'parent@dev.skh.local', 'reception@dev.skh.local'].map((x) => login(x)));
const tag = Date.now().toString(36).slice(-6);

const users = await call('GET', '/admin/users?pageSize=50', admin);
check('admin lists staff users', users.status === 200 && users.body.meta.total > 0, JSON.stringify(users.body).slice(0, 200));
check('student/parent accounts excluded from staff list', !users.body.data.some((u) => u.roles.some((r) => ['STUDENT', 'PARENT'].includes(r.role.key))));
check('parent cannot list users', (await call('GET', '/admin/users', parent)).status === 403);
check('teacher cannot read audit', (await call('GET', '/admin/audit', teacher)).status === 403);

const roles = (await call('GET', '/admin/roles', admin)).body;
check('roles + permission catalogue', roles.data.length >= 10 && roles.meta.catalogue.includes('users.manage'));
const superRole = roles.data.find((r) => r.key === 'SUPER_ADMIN');
check('admin cannot invite a SUPER_ADMIN', (await call('POST', '/admin/users', admin, { displayName: 'Escalate', email: `esc-${tag}@dev.skh.local`, roleKey: 'SUPER_ADMIN' })).status === 403);
check('cannot invite with STUDENT role', (await call('POST', '/admin/users', admin, { displayName: 'Wrong role', email: `wr-${tag}@dev.skh.local`, roleKey: 'STUDENT' })).status === 400);
check('cannot invite onto an existing email (no takeover)', (await call('POST', '/admin/users', admin, { displayName: 'Takeover', email: 'teacher@dev.skh.local', roleKey: 'RECEPTIONIST' })).status === 409);
const email = `e2e-staff-${tag}@dev.skh.local`;
const inv = await call('POST', '/admin/users', admin, { displayName: `E2E Staff ${tag}`, email, roleKey: 'RECEPTIONIST', position: 'Front desk' });
check('admin invites receptionist', inv.status === 201 && inv.body.data.status === 'INVITED', JSON.stringify(inv.body));
const uid = inv.body.data.id;
const token = await inviteTokenFor(email);
check('invitation delivered via outbox (dev log)', !!token);
const acc = await call('POST', '/auth/invitation/accept', null, { token, password: 'StaffPass12345' });
check('staff accepts invitation', acc.status === 200);
const staff = acc.body?.data?.accessToken;
check('new receptionist cannot manage users', (await call('POST', '/admin/users', staff, { displayName: 'x', email: `x-${tag}@dev.skh.local`, roleKey: 'RECEPTIONIST' })).status === 403);

check('admin cannot suspend self', (await call('POST', `/admin/users/${users.body.data.find((u) => u.email === 'admin@dev.skh.local')?.id}/status`, admin, { status: 'SUSPENDED' })).status === 400);
const sup = users.body.data.find((u) => u.roles.some((r) => r.role.key === 'SUPER_ADMIN'));
check('admin cannot suspend a super admin', !sup || (await call('POST', `/admin/users/${sup.id}/status`, admin, { status: 'SUSPENDED' })).status === 403);
check('suspend staff', (await call('POST', `/admin/users/${uid}/status`, admin, { status: 'SUSPENDED', reason: 'E2E' })).status === 204);
check('suspended user cannot sign in', !(await login(email, 'StaffPass12345')));
check('suspended user refresh/session revoked', (await call('GET', '/admin/audit', staff)).status !== 200);
check('reactivate staff', (await call('POST', `/admin/users/${uid}/status`, admin, { status: 'ACTIVE' })).status === 204);
check('reactivated user signs in', !!(await login(email, 'StaffPass12345')));

const acct = roles.data.find((r) => r.key === 'ACCOUNTANT');
check('admin changes role to accountant', (await call('PUT', `/admin/users/${uid}/roles`, admin, { roles: [{ roleId: acct.id, branchId: null }] })).status === 200);
check('cannot grant SUPER_ADMIN via role change', (await call('PUT', `/admin/users/${uid}/roles`, admin, { roles: [{ roleId: superRole.id, branchId: null }] })).status === 403);

// Custom roles
check('custom role with permission actor lacks is refused', (await call('POST', '/admin/roles', reception, { name: 'Bad', permissions: ['users.manage'] })).status === 403);
const cr = await call('POST', '/admin/roles', admin, { name: `E2E Viewer ${tag}`, permissions: ['students.read', 'classes.read'] });
check('create custom role', cr.status === 201, JSON.stringify(cr.body));
check('update custom role', (await call('PUT', `/admin/roles/${cr.body.data.id}`, admin, { name: `E2E Viewer ${tag}`, permissions: ['students.read'] })).status === 200);
check('system role is locked', (await call('PUT', `/admin/roles/${acct.id}`, admin, { name: 'Accountant', permissions: [] })).body?.error?.code === 'SYSTEM_ROLE_LOCKED');
check('delete unused custom role', (await call('DELETE', `/admin/roles/${cr.body.data.id}`, admin)).status === 204);

const au = await call('GET', `/admin/audit?q=${uid}&pageSize=20`, admin);
const actions = au.body.data.map((x) => x.action);
check('audit trail recorded', ['user.invited', 'user.suspended', 'user.reactivated', 'user.roles.changed'].every((a) => actions.includes(a)), JSON.stringify(actions));
check('audit has no secrets', !JSON.stringify(au.body).match(/token|password/i));
const g = await call('GET', '/admin/guardians?pageSize=5', admin);
check('guardians list', g.status === 200 && Array.isArray(g.body.data));
check('teacher cannot list guardians', (await call('GET', '/admin/guardians', teacher)).status === 403);

// leave test account suspended so it cannot be used
await call('POST', `/admin/users/${uid}/status`, admin, { status: 'SUSPENDED', reason: 'E2E cleanup' });
console.log(`\n${pass} passed, ${fail} failed`);
