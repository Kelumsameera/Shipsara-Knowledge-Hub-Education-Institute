'use client';
export class ApiError extends Error {
  constructor(public status: number, public code: string, public details?: unknown) { super(code); }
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
/** Map API error codes to translated messages. */
export function errorMessage(e: unknown, t: (k: string) => string) {
  if (!(e instanceof ApiError)) return t('errors.offline');
  const c = e.code;
  if (c.includes('.')) return t(c);
  if (e.status === 403) return t('errors.forbidden');
  if (e.status === 404) return t('errors.notFound');
  if (c === 'VALIDATION') return t('validation.required');
  return t('errors.generic');
}
