import { en } from './en';
import { si } from './si';

export type Locale = 'si' | 'en';
export const LOCALES: Locale[] = ['si', 'en'];
export const DEFAULT_LOCALE: Locale = 'si';
type DeepString<T> = { [K in keyof T]: T[K] extends string ? string : DeepString<T[K]> };
export type Messages = DeepString<typeof en>;
export const messages: Record<Locale, Messages> = { en, si };

type Path<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Path<T[K], `${P}${K}.`>;
}[keyof T & string];
export type MessageKey = Path<Messages>;

export function t(locale: Locale, key: string, vars: Record<string, string | number> = {}): string {
  const raw = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], messages[locale])
    ?? key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], messages.en);
  return typeof raw === 'string' ? interpolate(raw, vars) : key;
}

export function interpolate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (k in vars ? String(vars[k]) : ''));
}

/** Format a time for Sri Lankan display, e.g. "ප.ව. 3.55" or "3:55 PM". */
export function formatLocalTime(date: Date, locale: Locale, timeZone = 'Asia/Colombo'): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit', hour12: true })
    .formatToParts(date);
  const h = parts.find((p) => p.type === 'hour')!.value;
  const m = parts.find((p) => p.type === 'minute')!.value;
  const pm = parts.find((p) => p.type === 'dayPeriod')!.value.toUpperCase() === 'PM';
  return locale === 'si' ? `${pm ? 'ප.ව.' : 'පෙ.ව.'} ${h}.${m}` : `${h}:${m} ${pm ? 'PM' : 'AM'}`;
}

export { en, si };
