/**
 * Sipsara background worker.
 *
 * Queue: PostgreSQL itself (OutboxEvent / NotificationDelivery rows claimed with FOR UPDATE SKIP LOCKED).
 * This is durable and safe with several worker instances, so Redis is NOT required. Business events are
 * written in the same transaction as the change that caused them (transactional outbox), so nothing is lost
 * if the worker is down — it catches up on start.
 */
import { PrismaClient, Prisma } from '@skh/database';
import { handlers, SECRET_FIELDS } from './handlers';
import { buildAdapters, loadAdapters, PermanentError } from './adapters';
import { occurrences, colomboDate } from '@skh/config';

const db = new PrismaClient();
let adapters = buildAdapters();
let adaptersAt = 0;
/** Integration settings can change at runtime; refresh adapters at most once a minute. */
async function freshAdapters() { if (Date.now() - adaptersAt > 60_000) { adapters = await loadAdapters(db); adaptersAt = Date.now(); } return adapters; }
const MAX_OUTBOX_ATTEMPTS = 10;
const MAX_DELIVERY_ATTEMPTS = 5;
export const backoffMs = (attempt: number) => Math.min(30_000 * 2 ** (attempt - 1), 3600_000);
let stopping = false;

async function processOutbox(): Promise<number> {
  // Lease rows for 2 minutes; a crashed worker's lease simply expires.
  const claimed = await db.$queryRaw<{ id: string; type: string; payload: Prisma.JsonObject; attempts: number }[]>`
    UPDATE "OutboxEvent" SET attempts = attempts + 1, "availableAt" = now() + interval '2 minutes'
    WHERE id IN (SELECT id FROM "OutboxEvent" WHERE "processedAt" IS NULL AND "availableAt" <= now() AND attempts < ${MAX_OUTBOX_ATTEMPTS}
                 ORDER BY "createdAt" LIMIT 20 FOR UPDATE SKIP LOCKED)
    RETURNING id, type, payload, attempts`;
  for (const ev of claimed) {
    const handler = handlers[ev.type] as ((tx: Prisma.TransactionClient, p: Record<string, unknown>) => Promise<void>) | undefined;
    try {
      await db.$transaction(async (tx) => {
        if (handler) await handler(tx, ev.payload as Record<string, unknown>);
        const scrub = SECRET_FIELDS[ev.type];
        await tx.outboxEvent.update({
          where: { id: ev.id },
          data: { processedAt: new Date(), lastError: handler ? null : 'NO_HANDLER', ...(scrub ? { payload: scrub(ev.payload) as Prisma.InputJsonValue } : {}) },
        });
      }, { timeout: 30_000 });
    } catch (e) {
      const msg = (e as Error).message.slice(0, 500);
      console.error(`outbox ${ev.type} ${ev.id} failed (attempt ${ev.attempts}): ${msg}`);
      await db.outboxEvent.update({ where: { id: ev.id }, data: { lastError: msg, availableAt: new Date(Date.now() + backoffMs(ev.attempts)) } });
    }
  }
  return claimed.length;
}

async function processDeliveries(): Promise<number> {
  const claimed = await db.$queryRaw<{ id: string }[]>`
    UPDATE "NotificationDelivery" SET status = 'PROCESSING', attempts = attempts + 1, "nextAttemptAt" = now() + interval '5 minutes'
    WHERE id IN (SELECT id FROM "NotificationDelivery"
                 WHERE status IN ('QUEUED','PROCESSING') AND "nextAttemptAt" <= now() AND channel <> 'IN_APP'
                 ORDER BY "nextAttemptAt" LIMIT 25 FOR UPDATE SKIP LOCKED)
    RETURNING id`;
  for (const { id } of claimed) {
    const d = await db.notificationDelivery.findUniqueOrThrow({ where: { id }, include: { notification: { select: { category: true } } } });
    const adapter = (await freshAdapters())[d.channel as 'EMAIL' | 'SMS' | 'PUSH'];
    try {
      const r = await adapter.send(d.target, d.subject, d.body);
      await db.notificationDelivery.update({
        where: { id },
        data: {
          status: r.status, provider: r.provider, providerMsgId: r.providerMsgId, segments: r.segments, sentAt: new Date(),
          deliveredAt: r.status === 'DELIVERED' ? new Date() : null, lastError: null,
          // Single-use links must not sit in the database once sent.
          ...(d.notification.category === 'ACCOUNT' ? { body: d.body.replace(/https?:\/\/\S+token=\S+/g, '[link removed after sending]') } : {}),
        },
      });
    } catch (e) {
      const permanent = e instanceof PermanentError || d.attempts >= MAX_DELIVERY_ATTEMPTS;
      const msg = (e as Error).message.slice(0, 500);
      await db.notificationDelivery.update({
        where: { id },
        data: { status: permanent ? 'FAILED' : 'QUEUED', lastError: msg, nextAttemptAt: new Date(Date.now() + backoffMs(d.attempts)) },
      });
      if (e instanceof PermanentError && msg === 'DeviceNotRegistered') await db.device.updateMany({ where: { pushToken: d.target }, data: { pushToken: null } });
      console.error(`delivery ${d.channel} ${id} ${permanent ? 'FAILED' : 'retry'}: ${msg}`);
    }
  }
  return claimed.length;
}

/** Scheduled reminders: one hour before each class session. Dedupe key makes this safe to run repeatedly. */
async function scheduleReminders() {
  const now = Date.now();
  const sessions = await db.classSession.findMany({
    where: { startsAt: { gte: new Date(now + 50 * 60_000), lte: new Date(now + 65 * 60_000) }, status: { in: ['SCHEDULED', 'READY'] } },
    select: { id: true },
  });
  for (const s of sessions) {
    await db.outboxEvent.createMany({ data: [{ type: 'class.reminder', payload: { sessionId: s.id }, dedupeKey: `class.reminder:${s.id}` }], skipDuplicates: true });
  }
}

/** Keep 21 days of sessions generated for every active class (idempotent via unique scheduleId+startsAt). */
let lastGeneration = 0;
async function generateSessions() {
  if (Date.now() - lastGeneration < 3600_000) return;
  lastGeneration = Date.now();
  const from = colomboDate(new Date()), to = colomboDate(new Date(Date.now() + 21 * 86_400_000));
  const classes = await db.class.findMany({ where: { isActive: true }, include: { schedules: { where: { pausedAt: null } } } });
  let created = 0;
  for (const c of classes) {
    const hol = await db.holiday.findMany({ where: { date: { gte: new Date(from), lte: new Date(to) }, OR: [{ branchId: null }, { branchId: c.branchId }] } });
    const holidays = new Set(hol.map((h) => h.date.toISOString().slice(0, 10)));
    for (const s of c.schedules) {
      const r = await db.classSession.createMany({ data: occurrences(s, from, to, holidays).map((o) => ({ classId: c.id, scheduleId: s.id, classroomId: s.classroomId, startsAt: o.startsAt, endsAt: o.endsAt })), skipDuplicates: true });
      created += r.count;
    }
  }
  if (created) console.log(`Generated ${created} class sessions (${from} → ${to}).`);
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

async function loop(name: string, fn: () => Promise<number | void>, idleMs: number) {
  while (!stopping) {
    let busy = false;
    try { busy = ((await fn()) ?? 0) > 0; } catch (e) { console.error(`${name} loop error:`, (e as Error).message); }
    if (!busy) await new Promise((r) => setTimeout(r, idleMs));
  }
}

async function main() {
  await db.$connect();
  console.log('Sipsara worker started (PostgreSQL-backed queue).');
  const shutdown = () => { stopping = true; };
  process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
  await Promise.all([loop('outbox', processOutbox, 1000), loop('delivery', processDeliveries, 2000), loop('scheduler', async () => { await scheduleReminders(); await generateSessions(); await expireSubscriptions(); }, 60_000)]);
  await db.$disconnect();
  console.log('Worker stopped.');
}

if (require.main === module) main();
