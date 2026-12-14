'use client';
import { createContext, useContext, useCallback } from 'react';
import { t as translate, type Locale } from '@skh/i18n';

const Ctx = createContext<Locale>('si');
export function LocaleProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) { return <Ctx.Provider value={locale}>{children}</Ctx.Provider>; }
export function useLocale() { return useContext(Ctx); }
export function useT() {
  const locale = useLocale();
  return useCallback((key: string, vars?: Record<string, string | number>) => translate(locale, key, vars), [locale]);
}
/** Pick the Sinhala or English field of bilingual content; never pretends English content is translated. */
export function pick<T extends Record<string, any>>(o: T | null | undefined, base: string, locale: Locale): string {
  if (!o) return '';
  return (locale === 'si' ? o[`${base}Si`] || o[`${base}En`] : o[`${base}En`] || o[`${base}Si`]) ?? '';
}
export async function setLocale(locale: Locale) {
  document.cookie = `skh_locale=${locale}; path=/; max-age=31536000; samesite=lax`;
  // Persist on the account too when logged in (ignored if not).
  const saving = fetch('/api/v1/auth/locale', { method: 'POST', credentials: 'include', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ locale }) }).catch(() => {});
  await Promise.race([saving, new Promise((r) => setTimeout(r, 800))]);
  location.reload();
}
