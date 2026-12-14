import type { QueuedScan } from '@/lib/offlineQueue';

/** POST /attendance/sync accepts at most this many events per request. */
export const SYNC_BATCH = 200;
export type SyncRow = { idempotencyKey?: string; ok: boolean; error?: string };
export type RejectedScan = { event: QueuedScan; reason: string };

/** Refusals that stay true however often the scan is sent again, with the message that explains each one. */
export const REFUSED: Record<string, string> = {
  VALIDATION: 'validation.qrOrId',
  STUDENT_NOT_FOUND: 'errors.studentNotFound',
  STUDENT_NOT_ACTIVE: 'errors.scanStudentNotActive',
  SESSION_CANCELLED: 'errors.sessionCancelled',
  NOT_FOUND: 'errors.notFound',
  NOT_CHECKED_IN: 'errors.notCheckedIn',
  QR_SIGNATURE: 'errors.qrInvalid',
  QR_FORMAT: 'errors.qrInvalid',
  QR_EXPIRED: 'errors.qrExpired',
  IDEMPOTENCY_KEY_REUSED: 'web.scanFailed',
  'errors.notEnrolled': 'errors.notEnrolled',
};

/** Splits a server answer. An event that is in neither list was not settled and must stay in the queue. */
export function settle(events: QueuedScan[], rows: SyncRow[]): { sent: string[]; rejected: RejectedScan[] } {
  const byKey = new Map(rows.map((r) => [r.idempotencyKey, r]));
  const sent: string[] = []; const rejected: RejectedScan[] = [];
  for (const event of events) {
    const row = byKey.get(event.idempotencyKey);
    if (row?.ok) sent.push(event.idempotencyKey);
    else if (row?.error && Object.hasOwn(REFUSED, row.error)) rejected.push({ event, reason: REFUSED[row.error] });
  }
  return { sent, rejected };
}

/** Runs queue changes one after another on the latest stored queue, so a scan added during a sync is never overwritten. */
export function serialQueue<T>(read: () => Promise<T[]>, write: (items: T[]) => Promise<void>) {
  let last: Promise<unknown> = Promise.resolve();
  return (change: (items: T[]) => T[]): Promise<T[]> => {
    const run = last.then(async () => { const next = change(await read()); await write(next); return next; });
    last = run.catch(() => {});
    return run;
  };
}
