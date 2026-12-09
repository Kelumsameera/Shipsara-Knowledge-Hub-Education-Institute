// Notification SSE stream: auth required, each user receives only their own state, changes are pushed.
import { isolatedApi } from './_guard.mjs';
const API = await isolatedApi();
let pass = 0, fail = 0;
const check = (n, c, x = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  // Login is rate-limited per IP; wait it out like the other suites instead of failing on 429.
  if (r.status === 429) { await sleep(20000); return call(method, path, token, body); }
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null };
}
/** Opens a stream and records every `notifications` event. */
async function stream(token) {
  const ctl = new AbortController(); const events = [];
  const r = await fetch(API + '/notifications/stream', { headers: token ? { authorization: `Bearer ${token}` } : {}, signal: ctl.signal });
  if (r.status !== 200) return { status: r.status, events, close() {} };
  (async () => {
    const dec = new TextDecoder(); let buf = '';
    try { for await (const chunk of r.body) { buf += dec.decode(chunk, { stream: true }); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const block = buf.slice(0, i); buf = buf.slice(i + 2); const ev = /^event: (.+)$/m.exec(block)?.[1]; const d = /^data: (.+)$/m.exec(block)?.[1]; if (ev === 'notifications') events.push(JSON.parse(d)); } } } catch {}
  })();
  return { status: 200, type: r.headers.get('content-type'), events, close: () => ctl.abort() };
}
for (let i = 0; i < 40; i++) { try { if ((await fetch(API + '/health/live')).ok) break; } catch {} await sleep(1000); }
const login = async (id) => (await call('POST', '/auth/login', null, { identifier: id, password: 'Shipsara@2026' })).body?.data?.accessToken;
const [parent, admin] = await Promise.all([login('parent@dev.skh.local'), login('admin@dev.skh.local')]);

check('anonymous stream refused', (await stream(null)).status === 401);
const P = await stream(parent), A = await stream(admin);
check('stream is text/event-stream', P.status === 200 && P.type?.startsWith('text/event-stream'));
await sleep(2500);
const pc = (await call('GET', '/notifications?pageSize=1', parent)).body.meta.unread;
const ac = (await call('GET', '/notifications?pageSize=1', admin)).body.meta.unread;
check('parent gets own initial unread count', P.events.at(-1)?.unread === pc, JSON.stringify(P.events));
check('admin gets own initial unread count', A.events.at(-1)?.unread === ac, JSON.stringify(A.events));
check('payload carries only counts (no message content)', Object.keys(P.events[0] ?? {}).sort().join() === 'latest,unread');

// Parent reads everything: the parent's stream updates, the admin's stream does not.
const aBefore = A.events.length;
if (pc > 0) {
  await call('POST', '/notifications/read-all', parent);
  await sleep(6000);
  check('change pushed to the owner within one tick', P.events.at(-1)?.unread === 0, JSON.stringify(P.events));
} else check('change pushed to the owner within one tick (nothing unread; skipped)', true);
check('other users receive nothing from it', A.events.length === aBefore);
P.close(); A.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
