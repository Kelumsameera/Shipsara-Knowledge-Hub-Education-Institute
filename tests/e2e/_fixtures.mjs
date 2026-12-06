// Shared, test-owned fixtures. Every record created here is unique to the run (random tag), so tests never
// depend on the seeded sample schedule or on the current time of day.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function workerLog() {
  // Default: the file `pnpm dev:all` writes the worker's output to. Override with WORKER_LOG.
  const p = process.env.WORKER_LOG || fileURLToPath(new URL('../../.dev-logs/worker.log', import.meta.url));
  if (!existsSync(p)) {
    console.error(`Worker log not found at ${p}. Start the stack with pnpm dev:all or set WORKER_LOG to the running worker's stdout file.`);
    process.exit(2);
  }
  return p;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Waits for the dev adapter to log a message to `target` and returns the invitation token in it. */
export async function inviteTokenFor(target, ms = 20000) {
  const log = workerLog(); const end = Date.now() + ms;
  while (Date.now() < end) {
    const lines = readFileSync(log, 'utf8').split(/\r?\n/);
    for (let i = lines.length - 2; i >= 0; i--) {
      if (lines[i].startsWith('[DEV ') && lines[i].includes(`to=${target}`)) {
        const m = lines[i + 1]?.match(/token=([\w-]+)/); if (m) return m[1];
      }
    }
    await sleep(500);
  }
  return null;
}

/** Creates a fictional teacher via the real invitation flow and returns { id, token }. */
export async function createTeacher(call, admin, tag, password = 'TeacherPass123') {
  const email = `e2e-teacher-${tag.toLowerCase()}@dev.skh.local`;
  const r = await call('POST', '/teachers', admin, { fullName: `E2E Teacher ${tag}`, email });
  if (r.status !== 201) throw new Error('teacher create failed: ' + JSON.stringify(r.body));
  const invite = await inviteTokenFor(email);
  if (!invite) throw new Error('invitation for test teacher was not logged by the worker');
  const acc = await call('POST', '/auth/invitation/accept', null, { token: invite, password });
  if (acc.status !== 200) throw new Error('invitation accept failed: ' + JSON.stringify(acc.body));
  return { id: r.body.data.id, name: `E2E Teacher ${tag}`, token: acc.body.data.accessToken };
}

/** Colombo wall-clock (UTC+05:30) date/time `min` minutes from now. */
export function colomboAt(min) {
  const s = new Date(Date.now() + 330 * 60_000 + min * 60_000).toISOString();
  return { date: s.slice(0, 10), time: s.slice(11, 16) };
}

export function colomboTodayWindow(before, after) {
  const { date } = colomboAt(0);
  const start = colomboAt(-before);
  const end = colomboAt(after);
  return {
    date,
    startTime: start.date === date ? start.time : '00:00',
    endTime: end.date === date ? end.time : '23:59',
  };
}
