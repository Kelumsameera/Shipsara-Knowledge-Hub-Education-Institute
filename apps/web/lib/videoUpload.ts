'use client';
import { api, ApiError } from './api';

/**
 * Resumable direct-to-storage upload. Each part goes straight from the browser to the private bucket using a
 * presigned URL from the API, so the video never passes through Vercel or the API server. An interrupted
 * upload (closed tab, lost connection) resumes from the parts already stored when the same file is chosen again.
 */
type Pending = { assetId: string; partSize: number; partCount: number };
const keyFor = (lessonId: string, f: File) => `skh-upload:${lessonId}:${f.name}:${f.size}:${f.lastModified}`;

function putPart(url: string, blob: Blob, onBytes: (n: number) => void, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    x.upload.onprogress = (e) => onBytes(e.loaded);
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(`PART_${x.status}`)));
    x.onerror = () => reject(new Error('NETWORK'));
    signal.addEventListener('abort', () => { x.abort(); reject(new DOMException('aborted', 'AbortError')); });
    x.send(blob);
  });
}

export async function uploadLessonVideo(lessonId: string, file: File, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<'direct' | 'legacy'> {
  const k = keyFor(lessonId, file);
  let p: Pending | null = null;
  try { p = JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { p = null; }
  let uploaded = new Set<number>();
  if (p) {
    try { const r = await api<{ uploaded: { partNumber: number }[] }>(`/video-uploads/${p.assetId}/parts`, { method: 'POST', body: { partNumbers: [] } }); uploaded = new Set(r.data.uploaded.map((u) => u.partNumber)); }
    catch { p = null; localStorage.removeItem(k); }
  }
  if (!p) {
    try {
      const r = await api<Pending>(`/lessons/${lessonId}/video/uploads`, { method: 'POST', body: { fileName: file.name, size: file.size, mimeType: file.type } });
      p = r.data; localStorage.setItem(k, JSON.stringify(p));
    } catch (e) {
      // No object storage configured: local development keeps the older single-request upload.
      if (e instanceof ApiError && e.code === 'VIDEO_STORAGE_NOT_CONFIGURED') {
        const fd = new FormData(); fd.append('file', file);
        await api(`/lessons/${lessonId}/video`, { method: 'POST', body: fd });
        onProgress(1); return 'legacy';
      }
      throw e;
    }
  }
  const { assetId, partSize, partCount } = p;
  const sizeOf = (n: number) => Math.min(file.size, n * partSize) - (n - 1) * partSize;
  let doneBytes = [...uploaded].reduce((s, n) => s + sizeOf(n), 0);
  const inFlight = new Map<number, number>();
  const report = () => onProgress(Math.min(1, (doneBytes + [...inFlight.values()].reduce((a, b) => a + b, 0)) / file.size));
  report();
  const todo = Array.from({ length: partCount }, (_, i) => i + 1).filter((n) => !uploaded.has(n));
  const worker = async () => {
    while (todo.length) {
      if (signal.aborted) throw new DOMException('aborted', 'AbortError');
      const n = todo.shift()!;
      for (let attempt = 1; ; attempt++) {
        try {
          const s = await api<{ urls: { url: string }[] }>(`/video-uploads/${assetId}/parts`, { method: 'POST', body: { partNumbers: [n] } });
          await putPart(s.data.urls[0].url, file.slice((n - 1) * partSize, Math.min(file.size, n * partSize)), (b) => { inFlight.set(n, b); report(); }, signal);
          inFlight.delete(n); doneBytes += sizeOf(n); report(); break;
        } catch (e) {
          inFlight.delete(n);
          if ((e as Error).name === 'AbortError' || attempt >= 4) throw e;
          await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
        }
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  await api(`/video-uploads/${assetId}/complete`, { method: 'POST' });
  localStorage.removeItem(k);
  return 'direct';
}
