import { Logger } from '@nestjs/common';
import type { PrismaClient } from '@skh/database';
import { dispatchNow } from '@skh/worker/dist/dispatch';

/** Events whose emails must not wait for the background worker. */
const CRITICAL = ['auth.password_reset_requested', 'user.invited', 'auth.contact_verify'];
const log = new Logger('dispatch');

/**
 * Call after the transaction that emitted the event has committed. Runs in the background so the HTTP
 * response (and its timing) does not depend on SMTP. The worker picks up anything this does not finish.
 */
export function sendCriticalSoon(db: PrismaClient, userId: string) {
  setImmediate(async () => {
    try {
      const evs = await db.outboxEvent.findMany({ where: { processedAt: null, type: { in: CRITICAL }, payload: { path: ['userId'], equals: userId } }, select: { id: true, type: true } });
      for (const ev of evs) {
        const r = await dispatchNow(db, ev.id);
        log.log(JSON.stringify({ event: 'dispatch.immediate', type: ev.type, id: ev.id, ...r }));
      }
    } catch (e) {
      log.warn(`immediate dispatch failed; worker will retry: ${(e as Error).message.slice(0, 200)}`);
    }
  });
}
