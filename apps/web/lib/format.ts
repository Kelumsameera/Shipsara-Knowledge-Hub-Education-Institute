import type { Locale } from '@skh/i18n';
export const money = (minor: number, locale: Locale) => `${locale === 'si' ? 'රු.' : 'Rs.'} ${Math.floor(minor / 100).toLocaleString('en-LK')}${minor % 100 ? '.' + String(minor % 100).padStart(2, '0') : ''}`;
const DAYS: Record<Locale, string[]> = { en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], si: ['ඉරිදා', 'සඳුදා', 'අඟහරුවාදා', 'බදාදා', 'බ්‍රහස්පතින්දා', 'සිකුරාදා', 'සෙනසුරාදා'] };
export const day = (d: number, l: Locale) => DAYS[l][d];
export const time12 = (hm: string, l: Locale) => {
  const [h, m] = hm.split(':').map(Number); const pm = h >= 12; const h12 = h % 12 || 12;
  return l === 'si' ? `${pm ? 'ප.ව.' : 'පෙ.ව.'} ${h12}.${String(m).padStart(2, '0')}` : `${h12}:${String(m).padStart(2, '0')} ${pm ? 'PM' : 'AM'}`;
};
export const fmtTime = (iso: string | Date, l: Locale) => new Intl.DateTimeFormat(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
export const fmtDate = (iso: string | Date, l: Locale) => new Intl.DateTimeFormat(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso));
export const modeKey = (m: string) => (m === 'ONLINE' ? 'web.online' : m === 'HYBRID' ? 'web.hybrid' : 'web.physical');
