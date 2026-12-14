import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { api } from './api';

export type QueuedScan = {
  sessionId: string;
  qr?: string;
  studentNo?: string;
  direction: 'IN' | 'OUT';
  idempotencyKey: string;
  deviceTime: string;
};

const INDEX = 'skh.mobile.attendance.queue.index';
const eventKey = (id: string) => `skh.mobile.attendance.event.${id}`;

async function readQueue(): Promise<QueuedScan[]> {
  try {
    const raw = await AsyncStorage.getItem(INDEX); const ids: string[] = raw ? JSON.parse(raw) : [];
    const values = await Promise.all(ids.map((id) => SecureStore.getItemAsync(eventKey(id))));
    return values.flatMap((value) => { try { return value ? [JSON.parse(value) as QueuedScan] : []; } catch { return []; } });
  } catch { return []; }
}
async function writeQueue(items: QueuedScan[]) {
  const next = items; const oldRaw = await AsyncStorage.getItem(INDEX); const old: string[] = oldRaw ? JSON.parse(oldRaw) : [];
  const ids = next.map((x) => x.idempotencyKey);
  await Promise.all(next.map((x) => SecureStore.setItemAsync(eventKey(x.idempotencyKey), JSON.stringify(x))));
  await Promise.all(old.filter((id) => !ids.includes(id)).map((id) => SecureStore.deleteItemAsync(eventKey(id))));
  await AsyncStorage.setItem(INDEX, JSON.stringify(ids));
}

export async function enqueueScan(event: QueuedScan) {
  const queue = await readQueue();
  // The same card in the same direction is already waiting: one scan is enough.
  const person = (x: QueuedScan) => x.qr ?? x.studentNo;
  if (queue.some((x) => x.sessionId === event.sessionId && x.direction === event.direction && person(x) === person(event))) return queue.length;
  await writeQueue([...queue, event]);
  return queue.length + 1;
}

export async function pendingScans() { return (await readQueue()).length; }

/** Refusals that stay true however often the scan is sent again. Anything else stays in the queue. */
const REFUSED = new Set([
  'VALIDATION', 'STUDENT_NOT_FOUND', 'STUDENT_NOT_ACTIVE', 'SESSION_CANCELLED', 'NOT_FOUND', 'NOT_CHECKED_IN',
  'QR_SIGNATURE', 'QR_FORMAT', 'QR_EXPIRED', 'IDEMPOTENCY_KEY_REUSED', 'errors.notEnrolled',
]);
const BATCH = 200; // the most /attendance/sync accepts in one request

/** Uploads queued scans. Accepted and finally refused ones leave the queue; `failed` counts the refused ones. */
export async function flushScans() {
  let sent = 0; let failed = 0;
  const queue = await readQueue();
  for (let i = 0; i < queue.length; i += BATCH) {
    const part = queue.slice(i, i + BATCH);
    try {
      const r = await api<{ data: { idempotencyKey?: string; ok: boolean; error?: string }[] }>('/attendance/sync', { method: 'POST', body: JSON.stringify({ events: part }) });
      const done = new Set<string>();
      for (const x of r.data ?? []) {
        if (!x.idempotencyKey || !(x.ok || REFUSED.has(x.error ?? ''))) continue;
        done.add(x.idempotencyKey);
        if (x.ok) sent++; else failed++;
      }
      // Read again: a scan may have been added while this was sending.
      await writeQueue((await readQueue()).filter((x) => !done.has(x.idempotencyKey)));
    } catch { break; }
  }
  return { sent, failed, pending: (await readQueue()).length };
}
