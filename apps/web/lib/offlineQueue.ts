'use client';
/**
 * Encrypted offline attendance queue. The AES-GCM key is non-extractable and lives in IndexedDB,
 * so queued scans in localStorage are unreadable outside this browser profile.
 */
const DB = 'skh-secure', STORE = 'keys', QKEY = 'skh_scan_queue';
function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function key(): Promise<CryptoKey> {
  const db = await idb();
  const existing = await new Promise<CryptoKey | undefined>((res) => { const g = db.transaction(STORE).objectStore(STORE).get('q'); g.onsuccess = () => res(g.result); g.onerror = () => res(undefined); });
  if (existing) return existing;
  const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  await new Promise((res) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(k, 'q'); tx.oncomplete = res; });
  return k;
}
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export interface QueuedScan { sessionId: string; qr?: string; studentNo?: string; direction: 'IN' | 'OUT'; idempotencyKey: string; deviceTime: string }
export async function readQueue(): Promise<QueuedScan[]> {
  const raw = localStorage.getItem(QKEY); if (!raw) return [];
  try {
    const { iv, data } = JSON.parse(raw);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await key(), unb64(data));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch { return []; }
}
export async function writeQueue(items: QueuedScan[]) {
  if (!items.length) { localStorage.removeItem(QKEY); return; }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), new TextEncoder().encode(JSON.stringify(items)));
  localStorage.setItem(QKEY, JSON.stringify({ iv: b64(iv), data: b64(data) }));
}
