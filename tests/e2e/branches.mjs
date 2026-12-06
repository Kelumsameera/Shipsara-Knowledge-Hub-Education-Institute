// Working-branch view: the x-branch header may only NARROW the signed scope; it can never widen it.
import { inviteTokenFor } from './_fixtures.mjs';
import { isolatedApi } from './_guard.mjs';
const API = await isolatedApi();
let pass = 0, fail = 0;
const check = (n, c, x = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, path, token, body, branch) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(branch ? { 'x-branch': branch } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 429) { await sleep(20000); return call(method, path, token, body, branch); }
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null, raw: t };
}
for (let i = 0; i < 40; i++) { try { if ((await fetch(API + '/health/live')).ok) break; } catch {} await sleep(1000); }
const login = async (id, pw = 'Shipsara@2026') => (await call('POST', '/auth/login', null, { identifier: id, password: pw })).body?.data?.accessToken;
const [sup, admin] = await Promise.all([login('superadmin@dev.skh.local'), login('admin@dev.skh.local')]);
const tag = Math.random().toString(36).slice(2, 7).toUpperCase();

const meSup = (await call('GET', '/auth/me', sup)).body.data;
check('institute-wide user is branch-wide', meSup.branchWide === true && meSup.branches.length >= 1);
const students = await call('GET', '/students?pageSize=1', sup);
const main = students.body.data[0];
check('seeded student visible institute-wide', !!main && students.body.meta.total > 0);
const nb = await call('POST', '/academics/branches', sup, { code: `E2E-${tag}`, name: `E2E Branch ${tag}` });
check('test branch created', nb.status === 201, nb.raw);
const newId = nb.body.data.id;
const mainBranch = (await call('GET', `/students/${main.id}`, sup)).body.data.branch.id;

const narrowed = await call('GET', '/students?pageSize=1', sup, null, newId);
check('narrowing to an empty branch hides other branches', narrowed.status === 200 && narrowed.body.meta.total === 0);
check('narrowed view blocks a direct read of another branch student', [403, 404].includes((await call('GET', `/students/${main.id}`, sup, null, newId)).status));
check('narrowing to own branch still shows data', (await call('GET', '/students?pageSize=1', sup, null, mainBranch)).body.meta.total > 0);
check('"all" is the same as no header', (await call('GET', '/students?pageSize=1', sup, null, 'all')).body.meta.total === students.body.meta.total);
check('malformed branch header refused', (await call('GET', '/students?pageSize=1', sup, null, "x' OR 1=1")).status === 403);

// A branch-scoped user cannot widen their scope with the header.
const email = `e2e-branch-${tag.toLowerCase()}@dev.skh.local`;
const inv = await call('POST', '/admin/users', admin, { displayName: `E2E Branch Staff ${tag}`, email, roleKey: 'RECEPTIONIST', branchId: mainBranch });
check('scoped receptionist invited', inv.status === 201, inv.raw);
const acc = await call('POST', '/auth/invitation/accept', null, { token: await inviteTokenFor(email), password: 'StaffPass12345' });
const rec = acc.body?.data?.accessToken;
check('scoped receptionist signed in', !!rec, acc.raw);
const meRec = (await call('GET', '/auth/me', rec)).body.data;
check('scoped user sees only their branch in the selector', meRec.branchWide === false && meRec.branches.length === 1 && meRec.branches[0].id === mainBranch);
const widen = await call('GET', '/students?pageSize=1', rec, null, newId);
check('scoped user cannot switch to another branch', widen.status === 403 && widen.body.error.code === 'BRANCH_SCOPE');
check('scoped user can pick their own branch', (await call('GET', '/students?pageSize=1', rec, null, mainBranch)).status === 200);

// Cleanup: test-owned branch only.
const del = await call('DELETE', `/academics/branches/${newId}`, sup);
check('test branch removed', [200, 204].includes(del.status), del.raw);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
