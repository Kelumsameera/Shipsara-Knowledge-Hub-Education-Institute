import { describe, it, expect } from 'vitest';
import { smsSegments, emailHtml } from '../src/adapters';
import { afterQuietHours } from '../src/notify';

describe('sms segments', () => {
  it('ascii', () => { expect(smsSegments('a'.repeat(160))).toBe(1); expect(smsSegments('a'.repeat(161))).toBe(2); });
  it('sinhala uses unicode limits', () => { expect(smsSegments('අ'.repeat(70))).toBe(1); expect(smsSegments('අ'.repeat(71))).toBe(2); });
});
describe('quiet hours (Asia/Colombo)', () => {
  it('daytime unchanged', () => { const d = new Date('2026-03-10T06:00:00Z'); expect(afterQuietHours(d)).toEqual(d); }); // 11:30 local
  it('22:00 local deferred to 07:00 next day', () => expect(afterQuietHours(new Date('2026-03-10T16:30:00Z')).toISOString()).toBe('2026-03-11T01:30:00.000Z'));
  it('05:00 local deferred to 07:00 same day', () => expect(afterQuietHours(new Date('2026-03-09T23:30:00Z')).toISOString()).toBe('2026-03-10T01:30:00.000Z'));
});
describe('email', () => { it('escapes html', () => expect(emailHtml('x', '<script>')).not.toContain('<script>')); });

describe('configurable quiet hours', () => {
  // 2026-12-06 16:00 UTC = 21:30 Colombo
  const late = new Date('2026-12-06T16:00:00Z');
  it('defaults hold messages until 07:00 Colombo', () => expect(afterQuietHours(late).toISOString()).toBe('2026-12-07T01:30:00.000Z'));
  it('custom 22–06 window: 21:30 is not quiet', () => expect(afterQuietHours(late, 22, 6)).toBe(late));
  it('custom 20–08 window releases at 08:00 Colombo', () => expect(afterQuietHours(late, 20, 8).toISOString()).toBe('2026-12-07T02:30:00.000Z'));
  it('same start and end means no quiet hours', () => expect(afterQuietHours(late, 9, 9)).toBe(late));
});
