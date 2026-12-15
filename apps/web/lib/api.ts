'use client';
export class ApiError extends Error {
  constructor(public status: number, public code: string, public details?: unknown) { super(code); }
}
/** A path on this site, or null. Browsers read `/\\host` like `//host`, so the resolved origin decides, not the text. */
export function localPath(p: string | null | undefined): string | null {
  if (!p?.startsWith('/')) return null;
  try { const u = new URL(p, 'https://self.invalid'); return u.origin === 'https://self.invalid' ? u.pathname + u.search + u.hash : null; } catch { return null; }
}
let refreshing: Promise<boolean> | null = null;
async function refresh() {
  refreshing ??= fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: '{}' })
    .then((r) => r.ok).finally(() => { setTimeout(() => (refreshing = null), 0); });
  return refreshing;
}
/** Working-branch view (a UI preference). The API only lets it narrow the user's own scope. */
export const BRANCH_KEY = 'skh_branch';
function branchHeader(): Record<string, string> {
  try { const b = localStorage.getItem(BRANCH_KEY); return b ? { 'x-branch': b } : {}; } catch { return {}; }
}
/** Browser API client: cookies carry the session; one silent refresh on 401. */
export async function api<T = any>(path: string, init: { method?: string; body?: unknown } = {}, retry = true): Promise<{ data: T; meta?: any }> {
  const r = await fetch(`/api/v1${path}`, {
    method: init.method ?? 'GET', credentials: 'include',
    headers: { ...(init.body !== undefined && !(init.body instanceof FormData) ? { 'content-type': 'application/json' } : {}), ...branchHeader() },
    body: init.body instanceof FormData ? init.body : init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (r.status === 401 && retry && !path.startsWith('/auth/login') && (await refresh())) return api(path, init, false);
  if (r.status === 204) return { data: undefined as T };
  const json = await r.json().catch(() => ({}));
  // A stale branch choice (scope changed) is dropped so the user is not locked out of every page.
  if (r.status === 403 && json?.error?.code === 'BRANCH_SCOPE' && branchHeader()['x-branch'] && retry) { try { localStorage.removeItem(BRANCH_KEY); } catch {} return api(path, init, false); }
  if (!r.ok) throw new ApiError(r.status, json?.error?.code ?? `HTTP_${r.status}`, json?.error?.details);
  return json;
}

function normalizeSameOriginApiUrl(pathOrUrl: string): string {
  if (pathOrUrl.startsWith('/api/v1/')) return pathOrUrl;
  if (pathOrUrl.startsWith('/')) return `/api/v1${pathOrUrl}`;
  throw new Error('PRIVATE_URL_MUST_BE_SAME_ORIGIN');
}

/** Fetch an authenticated same-origin binary resource (e.g. private image or PDF) with silent cookie refresh. */
export async function fetchPrivateBlob(pathOrUrl: string, retry = true): Promise<Blob> {
  const url = normalizeSameOriginApiUrl(pathOrUrl);
  const r = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
    headers: branchHeader(),
  });
  if (r.status === 401 && retry && (await refresh())) return fetchPrivateBlob(pathOrUrl, false);
  if (!r.ok) {
    const json = r.headers.get('content-type')?.includes('application/json') ? await r.json().catch(() => ({})) : {};
    if (r.status === 403 && json?.error?.code === 'BRANCH_SCOPE' && branchHeader()['x-branch'] && retry) {
      try { localStorage.removeItem(BRANCH_KEY); } catch {}
      return fetchPrivateBlob(pathOrUrl, false);
    }
    throw new ApiError(r.status, json?.error?.code ?? `HTTP_${r.status}`, json?.error?.details);
  }
  return r.blob();
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('BLOB_READ_FAILED'));
    reader.readAsDataURL(blob);
  });
}

export async function fetchPrivateDataUrl(pathOrUrl: string): Promise<string> {
  return blobToDataUrl(await fetchPrivateBlob(pathOrUrl));
}

export async function resolvePrivateImageMap(urls: Iterable<string | null | undefined>): Promise<Map<string, string>> {
  const unique = Array.from(new Set(Array.from(urls).filter((u): u is string => typeof u === 'string' && u.length > 0)));
  const resolved = new Map<string, string>();
  await Promise.all(unique.map(async (url) => {
    try {
      if (url.startsWith('data:') || url.startsWith('blob:')) {
        resolved.set(url, url);
      } else if (url.startsWith('/api/v1/')) {
        resolved.set(url, await fetchPrivateDataUrl(url));
      } else if (url.startsWith('/')) {
        const res = await fetch(url, { credentials: 'include' });
        if (res.ok) resolved.set(url, await blobToDataUrl(await res.blob()));
      }
    } catch {
      /* Missing or unauthorized image is omitted so callers render the explicit unavailable state. */
    }
  }));
  return resolved;
}
/** Map API error codes to translated messages. */
export function errorMessage(e: unknown, t: (k: string) => string) {
  if (!(e instanceof ApiError)) return t('errors.offline');
  const c = e.code;
  if (c.includes('.')) return t(c);
  if (e.status === 403) return t('errors.forbidden');
  if (e.status === 404) return t('errors.notFound');
  if (c === 'VALIDATION') {
    const m = Array.isArray(e.details) ? (e.details as { message?: string }[]).find((d) => typeof d?.message === 'string' && /^validation\.[a-zA-Z]+$/.test(d.message))?.message : undefined;
    return t(m ?? 'validation.required');
  }
  if (c === 'VISIT_ALREADY_ACTIVE') return t('visits.alreadyIn');
  if (c === 'NOT_CHECKED_IN') return t('visits.notIn');
  if (c === 'CONTACT_IN_USE') return t('errors.contactInUse');
  if (c === 'GUARDIAN_IS_STAFF') return t('errors.guardianIsStaff');
  if (c === 'CLASS_INVALID') return t('errors.classInvalid');
  if (c === 'MFA_INVALID') return t('errors.mfaInvalid');
  if (c === 'IDENTIFIER_IN_USE') return t('errors.identifierInUse');
  if (c === 'USER_LINKED') return t('errors.userLinked');
  if (c === 'GUARDIAN_LINKED') return t('errors.guardianLinked');
  if (c === 'STUDENT_NOT_ACTIVE') return t('errors.studentNotActive');
  if (c === 'ALREADY_ACTIVE') return t('errors.alreadyActive');
  if (c === 'CONTACT_REQUIRED') return t('errors.contactRequired');
  if (c === 'FILE_CONTENT_MISMATCH' || c === 'IMAGE_REQUIRED') return t('errors.fileContent');
  if (c === 'GALLERY_FULL' || c === 'EVENTS_FULL') return t('errors.siteListFull');
  if (c === 'SESSION_IN_FUTURE') return t('errors.sessionInFuture');
  if (c === 'REMOTE_DELETE_FAILED') return t('errors.remoteDeleteFailed');
  if (c === 'VIDEO_STORAGE_NOT_CONFIGURED') return t('errors.videoStorage');
  if (c === 'REASON_REQUIRED') return t('errors.reasonRequired');
  if (c === 'END_BEFORE_START') return t('errors.endBeforeStart');
  if (c === 'NOT_CHECKED_IN') return t('errors.notCheckedIn');
  if (c === 'TOO_SOON') return t('errors.tooSoon');
  if (c === 'DUPLICATE_CHECK_IN' || c === 'ALREADY_CHECKED_OUT') return t('errors.duplicateRecord');
  if (c === 'IDEMPOTENCY_KEY_REUSED') return t('errors.idempotencyReused');
  if (c === 'QR_OVERWRITE_CONFIRM_REQUIRED') return t('errors.qrOverwriteConfirm');
  if (c === 'OVERWRITE_CONFIRM_REQUIRED') return t('errors.overwriteConfirm');
  if (c === 'MANUAL_OVERWRITE_CONFIRM_REQUIRED') return t('errors.manualOverwriteConfirm');
  return t('errors.generic');
}
