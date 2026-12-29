/**
 * Sipsara background worker.
 *
 * Queue: PostgreSQL itself (OutboxEvent / NotificationDelivery rows claimed with FOR UPDATE SKIP LOCKED).
 * This is durable and safe with several worker instances, so Redis is NOT required. Business events are
 * written in the same transaction as the change that caused them (transactional outbox), so nothing is lost
 * if the worker is down — it catches up on start.
 */
import { PrismaClient, Prisma } from '@skh/database';
import { buildAdapters, loadAdapters } from './adapters';
import { runEvent, deliverOne, closeInterruptedSms, backoffMs } from './dispatch';
import { occurrences, missingOccurrences, existingRange, colomboDate } from '@skh/config';
import { hostname } from 'node:os';

const db = new PrismaClient();
let adapters = buildAdapters();
let adaptersAt = 0;
/** Integration settings can change at runtime; refresh adapters at most once a minute. */
async function freshAdapters() { if (Date.now() - adaptersAt > 60_000) { adapters = await loadAdapters(db); adaptersAt = Date.now(); } return adapters; }
const MAX_OUTBOX_ATTEMPTS = 10;
const VERSION = process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? process.env.WORKER_VERSION ?? 'dev';
/** Structured one-line logs; never include payloads, recipients or secrets. */
const log = (event: string, data: Record<string, unknown> = {}) => console.log(JSON.stringify({ t: new Date().toISOString(), svc: 'worker', v: VERSION, event, ...data }));
/** Liveness and counters persisted to SystemSetting('worker.status') so the API can report them (no HTTP server here). */
const stats = { startedAt: new Date().toISOString(), lastPollAt: null as string | null, lastJobAt: null as string | null, lastSchedulerAt: null as string | null, processed: 0, failed: 0, noHandler: 0, lastError: null as string | null };
/** dedicated = this process is the Render worker; embedded = loops running inside the API as a fallback. */
let MODE: 'dedicated' | 'embedded' = 'dedicated';
const OWNER = `${hostname()}:${process.pid}`;
const STALE_MS = 2 * 60_000;
async function heartbeat() {
  const value = { ...stats, version: VERSION, mode: MODE, owner: OWNER, heartbeatAt: new Date().toISOString() };
  await db.systemSetting.upsert({ where: { key: 'worker.status' }, create: { key: 'worker.status', value }, update: { value } });
}
function fatal(reason: string): never {
  console.error(JSON.stringify({ t: new Date().toISOString(), svc: 'worker', v: VERSION, event: 'fatal', reason }));
  process.exit(1);
}
export { backoffMs };
let stopping = false;

async function processOutbox(): Promise<number> {
  // Claim only the job about to run. Waiting behind a batch can outlast a lease.
  const claimed = await db.$queryRaw<{ id: string; type: string; payload: Prisma.JsonObject; attempts: number }[]>`
    UPDATE "OutboxEvent" SET attempts = attempts + 1, "availableAt" = now() + interval '2 minutes'
    WHERE id IN (SELECT id FROM "OutboxEvent" WHERE "processedAt" IS NULL AND "availableAt" <= now() AND attempts < ${MAX_OUTBOX_ATTEMPTS}
                 ORDER BY "createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED)
    RETURNING id, type, payload, attempts`;
  stats.lastPollAt = new Date().toISOString();
  for (const ev of claimed) {
    try {
      const handled = await runEvent(db, ev);
      stats.processed++; stats.lastJobAt = new Date().toISOString(); if (!handled) stats.noHandler++;
      log('job.done', { type: ev.type, id: ev.id, attempt: ev.attempts, handled });
    } catch (e) {
      const msg = (e as Error).message.slice(0, 500);
      stats.failed++; stats.lastError = `${ev.type}: ${msg.slice(0, 200)}`;
      console.error(`outbox ${ev.type} ${ev.id} failed (attempt ${ev.attempts}): ${msg}`);
      await db.outboxEvent.update({ where: { id: ev.id }, data: { lastError: msg, availableAt: new Date(Date.now() + backoffMs(ev.attempts)) } });
    }
  }
  return claimed.length;
}

async function processDeliveries(): Promise<number> {
  const adapters = await freshAdapters();
  const unknown = await closeInterruptedSms(db);
  if (unknown) log('sms.result_unknown', { count: unknown });
  const claimed = await db.$queryRaw<{ id: string }[]>`
    UPDATE "NotificationDelivery" SET status = 'PROCESSING', attempts = attempts + 1, "nextAttemptAt" = now() + interval '5 minutes'
    WHERE id IN (SELECT id FROM "NotificationDelivery"
                 WHERE status IN ('QUEUED','PROCESSING') AND "nextAttemptAt" <= now() AND channel <> 'IN_APP'
                 ORDER BY "nextAttemptAt" LIMIT 1 FOR UPDATE SKIP LOCKED)
    RETURNING id`;
  for (const { id } of claimed) await deliverOne(db, id, adapters);
  return claimed.length;
}

/**
 * Scheduled reminders: about one hour before each class session. The window reaches down to 10 minutes so a
 * reminder still goes out if this process was asleep or restarting at the one-hour mark. The dedupe key sends it once.
 */
async function scheduleReminders() {
  const now = Date.now();
  const sessions = await db.classSession.findMany({
    where: { startsAt: { gte: new Date(now + 10 * 60_000), lte: new Date(now + 65 * 60_000) }, status: { in: ['SCHEDULED', 'READY'] } },
    select: { id: true },
  });
  for (const s of sessions) {
    await db.outboxEvent.createMany({ data: [{ type: 'class.reminder', payload: { sessionId: s.id }, dedupeKey: `class.reminder:${s.id}` }], skipDuplicates: true });
  }
}

/** Keep 21 days of sessions generated for every active class (idempotent: one per slot and week, unique scheduleId+startsAt). */
let lastGeneration = 0;
export async function generateSessions() {
  if (Date.now() - lastGeneration < 3600_000) return;
  const from = colomboDate(new Date()), to = colomboDate(new Date(Date.now() + 21 * 86_400_000));
  const classes = await db.class.findMany({ where: { isActive: true }, include: { schedules: { where: { pausedAt: null } } } });
  let created = 0;
  for (const c of classes) {
    const hol = await db.holiday.findMany({ where: { date: { gte: new Date(from), lte: new Date(to) }, OR: [{ branchId: null }, { branchId: c.branchId }] } });
    const holidays = new Set(hol.map((h) => h.date.toISOString().slice(0, 10)));
    const have = await db.classSession.findMany({ where: { scheduleId: { in: c.schedules.map((s) => s.id) }, startsAt: existingRange(from, to) }, select: { scheduleId: true, startsAt: true } });
    for (const s of c.schedules) {
      const missing = missingOccurrences(occurrences(s, from, to, holidays), have.filter((x) => x.scheduleId === s.id).map((x) => x.startsAt));
      const r = await db.classSession.createMany({ data: missing.map((o) => ({ classId: c.id, scheduleId: s.id, classroomId: s.classroomId, startsAt: o.startsAt, endsAt: o.endsAt })), skipDuplicates: true });
      created += r.count;
    }
  }
  lastGeneration = Date.now();
  if (created) console.log(`Generated ${created} class sessions (${from} → ${to}).`);
}

/**
 * Subscription-expiry and overdue-fee reminders. Runs at most every 30 minutes; dedupe keys make repeats harmless
 * (one expiry notice per subscription, one overdue reminder per invoice per ISO week).
 */
const REMINDER_BATCH = 500;
/** Every matching row in id order, a batch at a time, so a long list is never cut off. */
async function inBatches(find: (afterId: string, take: number) => Promise<{ id: string }[]>, run: (rows: { id: string }[]) => Promise<unknown>) {
  for (let after = ''; ;) {
    const rows = await find(after, REMINDER_BATCH);
    if (rows.length) await run(rows);
    if (rows.length < REMINDER_BATCH) return;
    after = rows[rows.length - 1].id;
  }
}
let lastReminderRun = 0;
async function extendedVisits(now = new Date()) {
  const row = await db.systemSetting.findUnique({ where: { key: 'settings.visits' } });
  const cfg = row?.value as { closingHour: number; closingMinute: number; alertAfterMinutes: number; extendedSms?: boolean } | undefined;
  if (!cfg?.extendedSms) return;
  const offset = 330 * 60000;
  const threshold = (cfg.closingHour * 60 + cfg.closingMinute + cfg.alertAfterMinutes) * 60000;
  const before = new Date((Math.floor((now.getTime() + offset - threshold) / 86400000) + 1) * 86400000 - offset);
  const visits = await db.visit.findMany({ where: { status: 'ACTIVE', checkedInAt: { lt: before } }, include: { visitType: true } });
  if (!visits.length) return;
  await db.outboxEvent.createMany({ skipDuplicates: true, data: visits.map(v => {
    const eventId = 'visit:' + v.id + ':EXTENDED';
    return { type: 'visit.extended', dedupeKey: eventId, payload: { eventId, visitId: v.id, studentId: v.studentId,
      at: now.toISOString(), purposeEn: v.visitType.nameEn, purposeSi: v.visitType.nameSi } };
  }) });
}

export async function scheduleFinanceReminders(now = new Date()) {
  if (now.getTime() - lastReminderRun < 30 * 60_000) return;
  await inBatches(
    (after, take) => db.subscription.findMany({ where: { id: { gt: after }, status: 'ACTIVE', endsAt: { gt: now, lte: new Date(now.getTime() + 3 * 86_400_000) } }, select: { id: true }, orderBy: { id: 'asc' }, take }),
    (rows) => db.outboxEvent.createMany({ data: rows.map((x) => ({ type: 'subscription.expiring', payload: { subscriptionId: x.id }, dedupeKey: `subscription.expiring:${x.id}` })), skipDuplicates: true }),
  );
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const week = `${now.getUTCFullYear()}-W${Math.ceil(((today.getTime() - Date.UTC(now.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7)}`;
  await inBatches(
    (after, take) => db.invoice.findMany({ where: { id: { gt: after }, status: { in: ['ISSUED', 'PARTIALLY_PAID'] }, dueDate: { lt: today } }, select: { id: true }, orderBy: { id: 'asc' }, take }),
    (rows) => db.outboxEvent.createMany({ data: rows.map((x) => ({ type: 'invoice.overdue', payload: { invoiceId: x.id, week }, dedupeKey: `invoice.overdue:${x.id}:${week}` })), skipDuplicates: true }),
  );
  lastReminderRun = now.getTime();
}

/** ACTIVE → GRACE_PERIOD after the end date; EXPIRED (access revoked) after grace. Runs every scheduler tick. */
async function expireSubscriptions() {
  const now = new Date();
  await db.subscription.updateMany({ where: { status: 'ACTIVE', endsAt: { lt: now }, graceEndsAt: { gt: now } }, data: { status: 'GRACE_PERIOD' } });
  const ending = await db.subscription.findMany({ where: { status: { in: ['ACTIVE', 'GRACE_PERIOD'] }, graceEndsAt: { lte: now } }, select: { id: true } });
  for (const x of ending) await db.$transaction([
    db.subscription.update({ where: { id: x.id }, data: { status: 'EXPIRED' } }),
    db.accessEntitlement.updateMany({ where: { subscriptionId: x.id, revokedAt: null }, data: { revokedAt: now } }),
  ]);
  if (ending.length) console.log(`Expired ${ending.length} subscriptions.`);
}

/** Embedded mode only works while no other live worker is heart-beating; dedicated mode always works. */
let active = true;
async function loop(name: string, fn: () => Promise<number | void>, idleMs: number) {
  while (!stopping) {
    // Re-check soon while on standby, so work starts right after this process becomes active (e.g. Render wake-up).
    if (!active) { await new Promise((r) => setTimeout(r, Math.min(idleMs, 2000))); continue; }
    let busy = false;
    try { busy = ((await fn()) ?? 0) > 0; } catch (e) { console.error(`${name} loop error:`, (e as Error).message); }
    if (!busy) await new Promise((r) => setTimeout(r, idleMs));
  }
}

async function main() {
  // Fail loudly instead of idling when required configuration is missing.
  const missing = ['DATABASE_URL', 'APP_ENCRYPTION_KEY'].filter((k) => !process.env[k]);
  if (missing.length) fatal(`missing environment: ${missing.join(', ')}`);
  log('starting', { node: process.version, pid: process.pid });
  try {
    await db.$connect();
    const [row] = await db.$queryRaw<{ db: string; pending: number }[]>`SELECT current_database() AS db, (SELECT count(*)::int FROM "OutboxEvent" WHERE "processedAt" IS NULL) AS pending`;
    log('db.connected', { database: row.db, pendingOutbox: row.pending });
  } catch (e) {
    fatal(`database connection failed: ${(e as Error).message.split(String.fromCharCode(10))[0].slice(0, 200)}`);
  }
  const shutdown = (sig: string) => { log('shutdown', { signal: sig }); stopping = true; };
  process.on('SIGINT', () => shutdown('SIGINT')); process.on('SIGTERM', () => shutdown('SIGTERM'));
  await heartbeat().catch((e) => fatal(`cannot write heartbeat: ${(e as Error).message.slice(0, 200)}`));
  const beat = setInterval(() => heartbeat().catch((e) => log('heartbeat.error', { error: (e as Error).message.slice(0, 200) })), 30_000);
  log('ready', { loops: ['outbox', 'delivery', 'scheduler'] });
  await Promise.all([
    loop('outbox', processOutbox, 1000),
    loop('delivery', processDeliveries, 2000),
    loop('scheduler', async () => { await scheduleReminders(); await generateSessions(); await expireSubscriptions(); await scheduleFinanceReminders(); await extendedVisits(); stats.lastSchedulerAt = new Date().toISOString(); }, 60_000),
  ]);
  clearInterval(beat);
  await heartbeat().catch(() => undefined);
  await db.$disconnect();
  log('stopped');
}

/**
 * Run the same loops inside another process (the API) when no dedicated worker is alive. Every 30 s it checks the
 * shared heartbeat: if a different process wrote it within 2 minutes, this copy stands by; otherwise it takes over
 * and writes the heartbeat itself. Running two copies briefly is still safe (rows are claimed with SKIP LOCKED and
 * every reminder/notification has a dedupe key). Never exits the host process on errors.
 */
export function startEmbeddedWorker(): { stop: () => Promise<void> } {
  MODE = 'embedded';
  active = false;
  const tick = async () => {
    try {
      const row = await db.systemSetting.findUnique({ where: { key: 'worker.status' } });
      const v = (row?.value ?? null) as { owner?: string; heartbeatAt?: string } | null;
      const othersAlive = !!v && v.owner !== OWNER && Date.now() - new Date(String(v.heartbeatAt ?? 0)).getTime() < STALE_MS;
      if (othersAlive !== !active) { active = !othersAlive; log(active ? 'embedded.active' : 'embedded.standby'); }
      if (active) await heartbeat();
    } catch (e) { log('embedded.tick.error', { error: (e as Error).message.slice(0, 200) }); }
  };
  void tick();
  const beat = setInterval(() => void tick(), 30_000);
  const loops = Promise.all([
    loop('outbox', processOutbox, 1000),
    loop('delivery', processDeliveries, 2000),
    loop('scheduler', async () => { await scheduleReminders(); await generateSessions(); await expireSubscriptions(); await scheduleFinanceReminders(); await extendedVisits(); stats.lastSchedulerAt = new Date().toISOString(); }, 60_000),
  ]);
  log('embedded.started', { owner: OWNER });
  return { stop: async () => { stopping = true; clearInterval(beat); await loops.catch(() => undefined); await db.$disconnect(); } };
}

if (require.main === module) {
  process.on('unhandledRejection', (e) => fatal(`unhandled rejection: ${(e as Error)?.message?.slice(0, 200) ?? String(e)}`));
  main().catch((e) => fatal(`startup failed: ${(e as Error).message.slice(0, 200)}`));
}
