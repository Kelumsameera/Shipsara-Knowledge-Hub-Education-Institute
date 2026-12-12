import { colomboDate } from '@skh/config/dist/timetable';
export * from '@skh/config/dist/timetable';

/** Fees due before this calendar day are more than 30 days overdue. Midnight UTC, the way date-only columns are stored. */
export const feeCutoff = (now: Date) => new Date(Date.parse(`${colomboDate(now)}T00:00:00Z`) - 30 * 86_400_000);
