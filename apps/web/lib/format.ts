import type { Locale } from '@skh/i18n';
export const money = (minor: number, locale: Locale) => `${locale === 'si' ? 'රු.' : 'Rs.'} ${Math.floor(minor / 100).toLocaleString('en-LK')}${minor % 100 ? '.' + String(minor % 100).padStart(2, '0') : ''}`;
const DAYS: Record<Locale, string[]> = { en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], si: ['ඉරිදා', 'සඳුදා', 'අඟහරුවාදා', 'බදාදා', 'බ්‍රහස්පතින්දා', 'සිකුරාදා', 'සෙනසුරාදා'] };
export const day = (d: number, l: Locale) => DAYS[l][d];
export const time12 = (hm: string, l: Locale) => {
  const [h, m] = hm.split(':').map(Number); const pm = h >= 12; const h12 = h % 12 || 12;
  return l === 'si' ? `${pm ? 'ප.ව.' : 'පෙ.ව.'} ${h12}.${String(m).padStart(2, '0')}` : `${h12}:${String(m).padStart(2, '0')} ${pm ? 'PM' : 'AM'}`;
};
export const fmtTime = (iso: string | Date, l: Locale) => new Intl.DateTimeFormat(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
const MONTHS_SI = ['ජනවාරි', 'පෙබරවාරි', 'මාර්තු', 'අප්‍රේල්', 'මැයි', 'ජූනි', 'ජූලි', 'අගෝස්තු', 'සැප්තැම්බර්', 'ඔක්තෝබර්', 'නොවැම්බර්', 'දෙසැම්බර්'];
/** Colombo calendar date as YYYY-MM-DD. */
export const colomboYmd = (iso: string | Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date(iso));
/**
 * A calendar day (YYYY-MM-DD) in words. Sinhala is built from our own names because many browsers ship
 * without Sinhala date data and would silently show English.
 * style: 'short' = weekday + day + month, 'full' = weekday + day + month + year, 'month' = month + year.
 */
export function calDay(ymd: string, l: Locale, style: 'short' | 'full' | 'month' = 'short') {
  const d = new Date(`${ymd}T12:00:00Z`);
  if (l === 'si') {
    const m = MONTHS_SI[d.getUTCMonth()], y = d.getUTCFullYear(), wd = DAYS.si[d.getUTCDay()];
    return style === 'month' ? `${y} ${m}` : style === 'full' ? `${y} ${m} ${d.getUTCDate()}, ${wd}` : `${wd}, ${m} ${d.getUTCDate()}`;
  }
  const o: Intl.DateTimeFormatOptions = style === 'month' ? { month: 'long', year: 'numeric' } : style === 'full' ? { dateStyle: 'full' } : { weekday: 'short', day: 'numeric', month: 'short' };
  return new Intl.DateTimeFormat('en-LK', { timeZone: 'UTC', ...o }).format(d);
}
export const fmtDate = (iso: string | Date, l: Locale) => calDay(colomboYmd(iso), l);
export const modeKey = (m: string) => (m === 'ONLINE' ? 'web.online' : m === 'HYBRID' ? 'web.hybrid' : 'web.physical');
