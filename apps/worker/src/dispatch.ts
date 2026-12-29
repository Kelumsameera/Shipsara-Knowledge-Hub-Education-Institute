/**
 * Per-job steps shared by the worker loops and by the API's immediate dispatch of critical emails
 * (password reset, invitations). Both claim rows with the same conditional UPDATEs, so a job is
 * processed by exactly one of them; the worker remains the retry path for temporary failures.
 */
import { Prisma, type PrismaClient } from '@skh/database';
import { handlers, SECRET_FIELDS } from './handlers';
import { loadAdapters, PermanentError, type Adapter, type SendResult } from './adapters';

/** With backoffMs this covers provider outages of about three hours; a bad recipient still fails at once (PermanentError). */
export const MAX_DELIVERY_ATTEMPTS = 10;
export const backoffMs = (attempt: number) => Math.min(30_000 * 2 ** (attempt - 1), 3600_000);
type Adapters = Record<'EMAIL' | 'SMS' | 'PUSH', Adapter>;

/** Runs the event's handler and acknowledges it in one transaction. Returns false when no handler exists. */
export async function runEvent(db: PrismaClient, ev: { id: string; type: string; payload: unknown }): Promise<boolean> {
  const handler = handlers[ev.type] as ((tx: Prisma.TransactionClient, p: Record<string, unknown>) => Promise<void>) | undefined;
  await db.$transaction(async (tx) => {
    if (handler) await handler(tx, ev.payload as Record<string, unknown>);
    const scrub = SECRET_FIELDS[ev.type];
    await tx.outboxEvent.update({
      where: { id: ev.id },
      data: { processedAt: new Date(), lastError: handler ? null : 'NO_HANDLER', ...(scrub ? { payload: scrub(ev.payload as Prisma.JsonObject) as Prisma.InputJsonValue } : {}) },
    });
  }, { timeout: 30_000 });
  return !!handler;
}

/** A class reminder is worthless once its class has started or no longer takes place. Returns why, or null to send. */
async function staleReminder(db: PrismaClient, n: { event: string; data: Prisma.JsonValue }): Promise<string | null> {
  const sessionId = n.event === 'CLASS_REMINDER' ? (n.data as { sessionId?: unknown } | null)?.sessionId : null;
  if (typeof sessionId !== 'string') return null;
  const s = await db.classSession.findUnique({ where: { id: sessionId }, select: { status: true, startsAt: true } });
  if (!s || ['CANCELLED', 'RESCHEDULED'].includes(s.status)) return 'CLASS_CANCELLED';
  return s.startsAt <= new Date() ? 'CLASS_STARTED' : null;
}

/** lastError marker while a provider call is in progress. If it is still there after the lease, the result is unknown. */
export const SENDING = 'SENDING';

/** Stores a provider's acceptance. The message is already out, so a database error here must never lead to a second send. */
async function recordSent(save: () => Promise<unknown>, waits = [200, 1000, 3000]) {
  for (let i = 0; ; i++) {
    try { await save(); return; }
    catch (e) {
      if (i >= waits.length) throw e;
      await new Promise((r) => setTimeout(r, waits[i]));
    }
  }
}

/**
 * SMS has no idempotency key. If the process stopped between calling the provider and saving the result, the message
 * may have arrived, so it is reported as FAILED for staff to check instead of being sent again.
 */
export async function closeInterruptedSms(db: PrismaClient): Promise<number> {
  const r = await db.notificationDelivery.updateMany({
    where: { channel: 'SMS', status: 'PROCESSING', lastError: SENDING, nextAttemptAt: { lte: new Date() } },
    data: { status: 'FAILED', lastError: 'SEND_RESULT_UNKNOWN: interrupted while sending' },
  });
  return r.count;
}

/** Sends one already-claimed delivery and records the outcome (retry with backoff, or FAILED). */
export async function deliverOne(db: PrismaClient, id: string, adapters: Adapters): Promise<'SENT' | 'RETRY' | 'FAILED' | 'SKIPPED'> {
  const d = await db.notificationDelivery.findUniqueOrThrow({ where: { id }, include: { notification: { select: { category: true, event: true, data: true } } } });
  const stale = await staleReminder(db, d.notification);
  if (stale) {
    await db.notificationDelivery.update({ where: { id }, data: { status: 'SKIPPED', lastError: stale } });
    return 'SKIPPED';
  }
  const adapter = adapters[d.channel as 'EMAIL' | 'SMS' | 'PUSH'];
  // Take the send itself. A slow batch can outlive its lease; whoever claimed the row later (higher attempts) owns it,
  // and an SMS whose send has already begun is never started a second time.
  const mine = await db.notificationDelivery.updateMany({
    where: { id, status: 'PROCESSING', attempts: d.attempts, ...(d.channel === 'SMS' ? { OR: [{ lastError: null }, { lastError: { not: SENDING } }] } : {}) },
    data: { lastError: SENDING, nextAttemptAt: new Date(Date.now() + 5 * 60_000) },
  });
  if (!mine.count) return 'SKIPPED';
  let r: SendResult;
  try {
    r = await adapter.send(d.target, d.subject, d.body, `delivery:${d.id}`);
  } catch (e) {
    const permanent = e instanceof PermanentError || d.attempts >= MAX_DELIVERY_ATTEMPTS;
    const msg = (e as Error).message.slice(0, 500);
    await db.notificationDelivery.update({
      where: { id },
      data: { status: permanent ? 'FAILED' : 'QUEUED', lastError: msg, nextAttemptAt: new Date(Date.now() + backoffMs(d.attempts)) },
    });
    if (e instanceof PermanentError && msg === 'DeviceNotRegistered') await db.device.updateMany({ where: { pushToken: d.target }, data: { pushToken: null } });
    console.error(`delivery ${d.channel} ${id} ${permanent ? 'FAILED' : 'retry'}: ${msg}`);
    return permanent ? 'FAILED' : 'RETRY';
  }
  await recordSent(() => db.notificationDelivery.update({
    where: { id },
    data: {
      status: r.status, provider: r.provider, providerMsgId: r.providerMsgId, segments: r.segments, sentAt: new Date(),
      deliveredAt: r.status === 'DELIVERED' ? new Date() : null, lastError: null,
      // Single-use links must not sit in the database once sent.
      ...(d.notification.category === 'ACCOUNT' ? { body: d.body.replace(/https?:\/\/\S+token=\S+/g, '[link removed after sending]') } : {}),
    },
  }));
  return 'SENT';
}

/**
 * Immediately process one outbox event and send its external deliveries.
 * Safe to race with the worker: each step only proceeds if its conditional claim succeeds.
 * If the send result is ambiguous (e.g. a timeout after the provider accepted it), an email is retried with the same
 * idempotency key, which the email service uses to avoid a second send; an SMS is not retried (see UnknownResultError).
 */
export type DispatchResult = { claimed: boolean; notified: number; deliveries: number; sent: number };

/**
 * Immediately process one outbox event: the handler creates in-app notifications at once, then the
 * external deliveries it queued are claimed and sent. With `deferDelivery` the external sends run in
 * the background so the caller (e.g. an attendance scan) gets a fast response.
 * Deliveries are found by the event's own notifications (dedupeKey `<eventId>:<userId>`), or by the
 * payload's userId for account events.
 */
export async function dispatchNow(db: PrismaClient, eventId: string, adapters?: Adapters, opts: { deferDelivery?: boolean } = {}): Promise<DispatchResult> {
  const [ev] = await db.$queryRaw<{ id: string; type: string; payload: Prisma.JsonObject }[]>`
    UPDATE "OutboxEvent" SET attempts = attempts + 1, "availableAt" = now() + interval '2 minutes'
    WHERE id = ${eventId} AND "processedAt" IS NULL AND "availableAt" <= now()
    RETURNING id, type, payload`;
  if (!ev) return { claimed: false, notified: 0, deliveries: 0, sent: 0 };
  await runEvent(db, ev);
  const domainId = typeof ev.payload.eventId === 'string' ? ev.payload.eventId : null;
  const userId = typeof ev.payload.userId === 'string' ? ev.payload.userId : null;
  let notified = 0;
  let claimed: { id: string }[] = [];
  if (domainId) {
    notified = await db.notification.count({ where: { dedupeKey: { startsWith: `${domainId}:` } } });
    claimed = await db.$queryRaw<{ id: string }[]>`
      UPDATE "NotificationDelivery" d SET status = 'PROCESSING', attempts = attempts + 1, "nextAttemptAt" = now() + interval '5 minutes'
      FROM "Notification" n
      WHERE d."notificationId" = n.id AND n."dedupeKey" LIKE ${domainId + ':%'}
        AND d.status = 'QUEUED' AND d.channel <> 'IN_APP' AND d."nextAttemptAt" <= now()
      RETURNING d.id`;
  } else if (userId) {
    claimed = await db.$queryRaw<{ id: string }[]>`
      UPDATE "NotificationDelivery" d SET status = 'PROCESSING', attempts = attempts + 1, "nextAttemptAt" = now() + interval '5 minutes'
      FROM "Notification" n
      WHERE d."notificationId" = n.id AND n."userId" = ${userId} AND d."createdAt" >= now() - interval '2 minutes'
        AND d.status = 'QUEUED' AND d.channel <> 'IN_APP' AND d."nextAttemptAt" <= now()
      RETURNING d.id`;
  }
  const send = async () => {
    const a = adapters ?? (await loadAdapters(db));
    let sent = 0;
    for (const { id } of claimed) {
      // One delivery that could not be recorded must not hold back the rest of the batch.
      try { if ((await deliverOne(db, id, a)) === 'SENT') sent++; }
      catch (e) { console.error(`delivery ${id} not recorded: ${(e as Error).message.slice(0, 200)}`); }
    }
    return sent;
  };
  if (opts.deferDelivery) {
    setImmediate(() => { send().catch((e) => console.error(`deferred delivery failed; worker will retry: ${(e as Error).message.slice(0, 200)}`)); });
    return { claimed: true, notified, deliveries: claimed.length, sent: 0 };
  }
  return { claimed: true, notified, deliveries: claimed.length, sent: await send() };
}
