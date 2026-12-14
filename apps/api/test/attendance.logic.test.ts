import { describe, it, expect } from 'vitest';
import { decide, deriveAttendanceSource, durationMinutes, evaluateManualTimes, finalize, parseQr, signDigitalQr, verifyDigitalQr, MIN_STAY_MS } from '../src/modules/attendance/attendance.logic';

const S = { startsAt: new Date('2026-03-10T10:00:00Z'), endsAt: new Date('2026-03-10T12:00:00Z') };
const at = (min: number) => new Date(S.startsAt.getTime() + min * 60_000);

describe('attendance transitions', () => {
  it('on-time check-in', () => expect(decide(null, 'IN', at(5), S, 10)).toMatchObject({ ok: true, status: 'CHECKED_IN' }));
  it('late check-in after grace', () => expect(decide(null, 'IN', at(11), S, 10)).toMatchObject({ ok: true, status: 'LATE' }));
  it('rejects double check-in', () => {
    const prev = { status: 'CHECKED_IN', checkInAt: at(0), checkOutAt: null };
    expect(decide(prev, 'IN', at(1), S, 10)).toEqual({ ok: false, code: 'DUPLICATE_CHECK_IN' });
  });
  it('rejects check-out without check-in', () => expect(decide(null, 'OUT', at(100), S, 10)).toEqual({ ok: false, code: 'NOT_CHECKED_IN' }));
  it('treats immediate re-scan as duplicate, not check-out', () => {
    const prev = { status: 'CHECKED_IN', checkInAt: at(0), checkOutAt: null };
    expect(decide(prev, 'OUT', new Date(at(0).getTime() + MIN_STAY_MS - 1), S, 10)).toEqual({ ok: false, code: 'TOO_SOON' });
  });
  it('early departure vs normal check-out', () => {
    const prev = { status: 'CHECKED_IN', checkInAt: at(0), checkOutAt: null };
    expect(decide(prev, 'OUT', at(60), S, 10)).toMatchObject({ status: 'EARLY_DEPARTURE' });
    expect(decide(prev, 'OUT', at(119), S, 10)).toMatchObject({ status: 'CHECKED_OUT' });
  });
  it('rejects second check-out', () => {
    expect(decide({ status: 'CHECKED_OUT', checkInAt: at(0), checkOutAt: at(120) }, 'OUT', at(125), S, 10)).toEqual({ ok: false, code: 'ALREADY_CHECKED_OUT' });
  });
  it('finalize', () => {
    expect(finalize(null, S, 10)).toBe('ABSENT');
    expect(finalize({ status: 'LATE', checkInAt: at(20), checkOutAt: null }, S, 10)).toBe('MISSING_CHECKOUT');
    expect(finalize({ status: 'CHECKED_OUT', checkInAt: at(0), checkOutAt: at(120) }, S, 10)).toBe('PRESENT');
    expect(finalize({ status: 'CHECKED_OUT', checkInAt: at(20), checkOutAt: at(120) }, S, 10)).toBe('LATE');
  });
});

describe('QR', () => {
  const key = 'k'.repeat(32), id = '6f1c2d4e-1111-4222-8333-444455556666';
  const card = 'b598d7ac-4ed0-4e0d-8933-d89feaba7200';
  const code = signDigitalQr(key, id, card, 1000);
  function verify(raw = code, time = 990, signingKey = key, currentCard = card) {
    const parsed = parseQr(signingKey, raw, time);
    if (parsed.kind !== 'student') throw new Error('Expected signed student code');
    return verifyDigitalQr(signingKey, parsed, currentCard, time, 0);
  }
  it('accepts valid digital QR without disclosing the card secret', () => {
    expect(code).not.toContain(card);
    expect(verify()).toBeNull();
  });
  it('rejects expired', () => expect(verify(code, 1001)).toBe('QR_EXPIRED'));
  it('rejects tampered', () => expect(verify(code.replace(id, id.replace('6f', '7f')))).toBe('QR_SIGNATURE'));
  it('rejects wrong key', () => expect(verify(code, 990, 'x'.repeat(32))).toBe('QR_SIGNATURE'));
  it('revokes digital codes on reissue', () => expect(verify(code, 990, key, 'replacement')).toBe('QR_SIGNATURE'));
  it('accepts printed card', () => expect(parseQr(key, `C1.${id}`)).toEqual({ kind: 'card', qrSecret: id }));
  it('rejects junk', () => expect(parseQr(key, 'hello')).toMatchObject({ kind: 'invalid' }));
});

describe('manual attendance helpers', () => {
  it('calculates attendance duration in minutes and rejects negative intervals', () => {
    expect(durationMinutes(at(5), at(95))).toBe(90);
    expect(durationMinutes(at(10), null)).toBeNull();
    expect(durationMinutes(at(30), at(10))).toBeNull();
  });

  it('derives QR, MANUAL, MIXED, and null sources accurately', () => {
    expect(deriveAttendanceSource([])).toEqual({ source: null, hasQrRecord: false, hasManualRecord: false });
    expect(deriveAttendanceSource([{ type: 'CHECK_IN', source: 'QR_DIGITAL' }])).toEqual({ source: 'QR', hasQrRecord: true, hasManualRecord: false });
    expect(deriveAttendanceSource([{ type: 'MANUAL_CHECK_IN', source: 'MANUAL_ID' }])).toEqual({ source: 'MANUAL', hasQrRecord: false, hasManualRecord: true });
    expect(
      deriveAttendanceSource([
        { type: 'CHECK_IN', source: 'QR_DIGITAL' },
        { type: 'MANUAL_CHECK_OUT', source: 'MANUAL_ID' },
      ]),
    ).toEqual({ source: 'MIXED', hasQrRecord: true, hasManualRecord: true });
  });

  it('evaluates manual arrival/departure timestamps using QR attendance rules', () => {
    expect(evaluateManualTimes(at(5), at(115), S, 10)).toEqual({ status: 'PRESENT', durationMinutes: 110 });
    expect(evaluateManualTimes(at(15), at(115), S, 10)).toEqual({ status: 'LATE', durationMinutes: 100 });
    expect(evaluateManualTimes(at(5), at(60), S, 10)).toEqual({ status: 'EARLY_DEPARTURE', durationMinutes: 55 });
    expect(evaluateManualTimes(at(15), null, S, 10)).toEqual({ status: 'LATE', durationMinutes: null });
  });

  it('preserves manual PRESENT, LATE, ABSENT, EXCUSED on finalize even without checkInAt', () => {
    expect(finalize({ status: 'PRESENT', checkInAt: null, checkOutAt: null }, S, 10)).toBe('PRESENT');
    expect(finalize({ status: 'LATE', checkInAt: null, checkOutAt: null }, S, 10)).toBe('LATE');
    expect(finalize({ status: 'EXCUSED', checkInAt: null, checkOutAt: null }, S, 10)).toBe('EXCUSED');
    expect(finalize({ status: 'ABSENT', checkInAt: null, checkOutAt: null }, S, 10)).toBe('ABSENT');
    expect(finalize(null, S, 10)).toBe('ABSENT');
  });
});
