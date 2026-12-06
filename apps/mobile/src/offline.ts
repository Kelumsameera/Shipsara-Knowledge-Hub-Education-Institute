import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { api, ApiError } from './api';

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
  const next = items.slice(-200); const oldRaw = await AsyncStorage.getItem(INDEX); const old: string[] = oldRaw ? JSON.parse(oldRaw) : [];
  const ids = next.map((x) => x.idempotencyKey);
  await Promise.all(next.map((x) => SecureStore.setItemAsync(eventKey(x.idempotencyKey), JSON.stringify(x))));
  await Promise.all(old.filter((id) => !ids.includes(id)).map((id) => SecureStore.deleteItemAsync(eventKey(id))));
  await AsyncStorage.setItem(INDEX, JSON.stringify(ids));
}

export async function enqueueScan(event: QueuedScan) {
  const queue = await readQueue();
  if (!queue.some((x) => x.idempotencyKey === event.idempotencyKey)) await writeQueue([...queue, event]);
  return queue.length + 1;
}

export async function pendingScans() { return (await readQueue()).length; }

/** Uploads queued scans independently; successful/permanent results are removed, network failures remain queued. */
export async function flushScans() {
  const queue = await readQueue();
  if (!queue.length) return { sent: 0, failed: 0, pending: 0 };
  try {
    const r = await api<{ data: { idempotencyKey?: string; ok: boolean; error?: string }[] }>('/attendance/sync', { method: 'POST', body: JSON.stringify({ events: queue }) });
    const result = new Map((r.data ?? []).map((x) => [x.idempotencyKey, x]));
    const remaining = queue.filter((x) => !result.has(x.idempotencyKey));
    await writeQueue(remaining);
    return { sent: queue.length - remaining.length, failed: (r.data ?? []).filter((x) => !x.ok).length, pending: remaining.length };
  } catch (e) {
    if (e instanceof ApiError && e.status >= 400) {
      return { sent: 0, failed: queue.length, pending: queue.length };
    }
    return { sent: 0, failed: 0, pending: queue.length };
  }
}
