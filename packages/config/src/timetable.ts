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

/** Monday of the Colombo calendar week containing a date (YYYY-MM-DD). */
export function weekOf(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - ((colomboWeekday(date) + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Occurrences of one weekly slot that still need a session. The slot meets once a week, so a week that already has a
 * session of it is left alone, whatever that session's time or status: one that was cancelled, moved or kept at the
 * old time after the slot changed must not come back as a second class. `existing` = start times of the slot's sessions
 * (see existingRange for which ones to load).
 */
export function missingOccurrences(occ: Occurrence[], existing: Date[]): Occurrence[] {
  const taken = new Set(existing.map((d) => weekOf(colomboDate(d))));
  return occ.filter((o) => !taken.has(weekOf(o.date)));
}

/** The whole weeks touched by a date range, as [start, end) instants. */
export function existingRange(fromDate: string, toDate: string): { gte: Date; lt: Date } {
  return { gte: localToUtc(weekOf(fromDate), '00:00'), lt: new Date(localToUtc(weekOf(toDate), '00:00').getTime() + 7 * 86_400_000) };
}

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
