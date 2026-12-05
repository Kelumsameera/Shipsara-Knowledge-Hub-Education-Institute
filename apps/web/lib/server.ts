import { cookies } from 'next/headers';
import type { Locale } from '@skh/i18n';
export async function getLocale(): Promise<Locale> {
  const c = (await cookies()).get('skh_locale')?.value;
  return c === 'en' ? 'en' : 'si';
}
const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';
/** Server-side fetch of public API data. Returns null when the API is unreachable so pages still render. */
export async function publicGet<T>(path: string, revalidate = 60): Promise<T | null> {
  try {
    const r = await fetch(`${API}/api/v1/public${path}`, { next: { revalidate } });
    if (!r.ok) return null;
    return ((await r.json()) as { data: T }).data;
  } catch { return null; }
}
