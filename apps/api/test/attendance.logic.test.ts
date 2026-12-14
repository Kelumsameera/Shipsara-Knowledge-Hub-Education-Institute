import { describe, it, expect } from 'vitest';
import { decide, finalize, parseQr, signDigitalQr, verifyDigitalQr, MIN_STAY_MS } from '../src/modules/attendance/attendance.logic';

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
