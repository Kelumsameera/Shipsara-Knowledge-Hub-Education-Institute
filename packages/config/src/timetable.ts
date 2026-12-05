/** Timetable rules. Local times are Asia/Colombo (UTC+05:30, no DST). */
const OFFSET_MIN = 330;

export const parseHm = (hm: string) => {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hm);
  if (!m) throw new Error('TIME_FORMAT');
  return Number(m[1]) * 60 + Number(m[2]);
};

/** Colombo calendar date (YYYY-MM-DD) + "HH:MM" → UTC instant. */
export function localToUtc(date: string, hm: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + (parseHm(hm) - OFFSET_MIN) * 60_000);
}

export function colomboDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(d);
}

export function colomboWeekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export const overlaps = (aStart: Date, aEnd: Date, bStart: Date, bEnd: Date) => aStart < bEnd && bStart < aEnd;

/** Do two weekly rules ever clash? Same weekday, overlapping clock time, overlapping validity window. */
export function weeklyRulesClash(
  a: { dayOfWeek: number; startTime: string; endTime: string; validFrom: Date; validUntil: Date | null },
  b: { dayOfWeek: number; startTime: string; endTime: string; validFrom: Date; validUntil: Date | null },
) {
  if (a.dayOfWeek !== b.dayOfWeek) return false;
  if (!(parseHm(a.startTime) < parseHm(b.endTime) && parseHm(b.startTime) < parseHm(a.endTime))) return false;
  const far = new Date('9999-12-31');
  return a.validFrom <= (b.validUntil ?? far) && b.validFrom <= (a.validUntil ?? far);
}

export interface Occurrence { date: string; startsAt: Date; endsAt: Date }

/** Generate sessions for a weekly rule between two Colombo dates (inclusive), skipping holidays. */
export function occurrences(
  rule: { dayOfWeek: number; startTime: string; endTime: string; validFrom: Date; validUntil: Date | null },
  fromDate: string, toDate: string, holidays: Set<string>,
): Occurrence[] {
  if (parseHm(rule.endTime) <= parseHm(rule.startTime)) throw new Error('END_BEFORE_START');
  const out: Occurrence[] = [];
  const start = new Date(`${fromDate}T00:00:00Z`), end = new Date(`${toDate}T00:00:00Z`);
  const vf = rule.validFrom.toISOString().slice(0, 10), vu = rule.validUntil?.toISOString().slice(0, 10);
  for (let d = start; d <= end; d = new Date(d.getTime() + 86_400_000)) {
    const date = d.toISOString().slice(0, 10);
    if (colomboWeekday(date) !== rule.dayOfWeek || date < vf || (vu && date > vu) || holidays.has(date)) continue;
    out.push({ date, startsAt: localToUtc(date, rule.startTime), endsAt: localToUtc(date, rule.endTime) });
  }
  return out;
}
