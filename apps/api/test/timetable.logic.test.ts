import { describe, it, expect } from 'vitest';
import { localToUtc, occurrences, weeklyRulesClash, colomboDate, overlaps, feeCutoff } from '../src/modules/academics/timetable.logic';

const rule = (o: Partial<{ dayOfWeek: number; startTime: string; endTime: string; validFrom: Date; validUntil: Date | null }> = {}) =>
  ({ dayOfWeek: 6, startTime: '15:30', endTime: '17:30', validFrom: new Date('2026-01-01'), validUntil: null, ...o });

describe('timetable', () => {
  it('converts Colombo local time to UTC', () => expect(localToUtc('2026-03-14', '15:30').toISOString()).toBe('2026-03-14T10:00:00.000Z'));
  it('online access stops only after more than 30 days overdue', () => {
    const due = new Date('2026-11-01'); // date-only column
    expect(due < feeCutoff(new Date('2026-12-01T10:00:00Z'))).toBe(false); // 30 days
    expect(due < feeCutoff(new Date('2026-12-01T18:29:00Z'))).toBe(false); // still 1 December in Colombo
    expect(due < feeCutoff(new Date('2026-12-01T18:31:00Z'))).toBe(true); // 31 days
  });
  it('colombo date near midnight', () => expect(colomboDate(new Date('2026-03-14T19:00:00Z'))).toBe('2026-03-15'));
  it('generates Saturdays and skips holidays', () => {
    const occ = occurrences(rule(), '2026-03-01', '2026-03-31', new Set(['2026-03-21']));
    expect(occ.map((o) => o.date)).toEqual(['2026-03-07', '2026-03-14', '2026-03-28']);
  });
  it('respects validity window', () => expect(occurrences(rule({ validUntil: new Date('2026-03-10') }), '2026-03-01', '2026-03-31', new Set()).length).toBe(1));
  it('rejects inverted times', () => expect(() => occurrences(rule({ endTime: '15:00' }), '2026-03-01', '2026-03-07', new Set())).toThrow());
  it('detects weekly clash', () => {
    expect(weeklyRulesClash(rule(), rule({ startTime: '17:00', endTime: '18:00' }))).toBe(true);
    expect(weeklyRulesClash(rule(), rule({ startTime: '17:30', endTime: '18:30' }))).toBe(false); // back-to-back ok
    expect(weeklyRulesClash(rule(), rule({ dayOfWeek: 0 }))).toBe(false);
    expect(weeklyRulesClash(rule({ validUntil: new Date('2026-02-01') }), rule({ validFrom: new Date('2026-03-01') }))).toBe(false);
  });
  it('interval overlap', () => expect(overlaps(new Date(0), new Date(10), new Date(10), new Date(20))).toBe(false));
});
