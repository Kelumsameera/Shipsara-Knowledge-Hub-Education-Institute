import { cache } from 'react';
import { cookies } from 'next/headers';
import type { Locale } from '@skh/i18n';
export async function getLocale(): Promise<Locale> {
  const c = (await cookies()).get('skh_locale')?.value;
  return c === 'en' ? 'en' : 'si';
}
const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';
/** The API host sleeps when idle and can take long to wake up; a visitor should not stare at an empty tab that long. */
const WAIT_MS = 12_000;
export type Loaded<T> = { data: T | null; failed: boolean };
const load = cache(async (path: string, revalidate: number): Promise<Loaded<unknown>> => {
  try {
    const r = await fetch(`${API}/api/v1/public${path}`, { next: { revalidate }, signal: AbortSignal.timeout(WAIT_MS) });
    if (r.ok) return { data: ((await r.json()) as { data: unknown }).data, failed: false };
    return { data: null, failed: r.status !== 404 };
  } catch { return { data: null, failed: true }; }
});
/** Server-side fetch of public API data. `failed` tells "could not ask" apart from "does not exist". */
export const publicFetch = <T>(path: string, revalidate = 60) => load(path, revalidate) as Promise<Loaded<T>>;
/** The same for callers that can simply leave the part out. */
export const publicGet = async <T>(path: string, revalidate = 60): Promise<T | null> => (await publicFetch<T>(path, revalidate)).data;
