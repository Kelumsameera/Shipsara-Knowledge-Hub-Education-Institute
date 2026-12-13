/** Where a student is in a course that runs for a fixed number of months. Dates are Colombo calendar days (YYYY-MM-DD). */
export interface CourseProgress {
  state: "UPCOMING" | "RUNNING" | "DONE";
  start: string;
  /** Last day of the course. */
  end: string;
  percent: number;
  /** The month being studied now, 1 to `months`; 0 before the course starts. */
  month: number;
  months: number;
}

const DAY = 86_400_000;
const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const colomboYmd = (d: string | Date) => ymd(new Date(d).getTime() + 330 * 60_000);

/** Same day `n` months later; a day the month does not have becomes its last day (31 Jan → 28 Feb). */
function addMonths(day: string, n: number): number {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return Date.UTC(y, m - 1 + n, Math.min(d, last));
}

/**
 * Counted from the class's start date, or from the day the student joined when the class has none.
 * Null when the class has no duration, because then there is no end to measure against.
 */
export function courseProgress(
  cls: { startDate?: string | Date | null; durationMonths?: number | null },
  enrolledAt: string | Date,
  now: Date = new Date(),
): CourseProgress | null {
  const months = cls.durationMonths;
  if (!months || months < 1) return null;
  // startDate is a plain calendar date (midnight UTC), enrolledAt is a moment in time.
  const start = cls.startDate ? new Date(cls.startDate).toISOString().slice(0, 10) : colomboYmd(enrolledAt);
  const from = Date.parse(start);
  const until = addMonths(start, months); // first day after the course
  const today = Date.parse(colomboYmd(now));
  const base = { start, end: ymd(until - DAY), months };
  if (today < from) return { ...base, state: "UPCOMING", percent: 0, month: 0 };
  if (today >= until) return { ...base, state: "DONE", percent: 100, month: months };
  let month = 1;
  while (month < months && addMonths(start, month) <= today) month++;
  return { ...base, state: "RUNNING", percent: Math.floor(((today - from) / (until - from)) * 100), month };
}
