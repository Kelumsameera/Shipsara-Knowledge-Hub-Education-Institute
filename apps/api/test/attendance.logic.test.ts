import { describe, it, expect } from 'vitest';
import { decide, finalize, parseQr, signDigitalQr, MIN_STAY_MS } from '../src/modules/attendance/attendance.logic';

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
    expect(finalize(null)).toBe('ABSENT');
    expect(finalize({ status: 'LATE', checkInAt: at(20), checkOutAt: null })).toBe('MISSING_CHECKOUT');
    expect(finalize({ status: 'CHECKED_OUT', checkInAt: at(0), checkOutAt: at(120) })).toBe('PRESENT');
    expect(finalize({ status: 'LATE', checkInAt: at(20), checkOutAt: at(120) })).toBe('LATE');
  });
});

describe('QR', () => {
  const key = 'k'.repeat(32), id = '6f1c2d4e-1111-4222-8333-444455556666';
  it('accepts valid digital QR', () => expect(parseQr(key, signDigitalQr(key, id, 1000), 990)).toEqual({ kind: 'digital', qrSecret: id }));
  it('rejects expired', () => expect(parseQr(key, signDigitalQr(key, id, 1000), 1001)).toMatchObject({ kind: 'invalid', reason: 'QR_EXPIRED' }));
  it('rejects tampered', () => expect(parseQr(key, signDigitalQr(key, id, 1000).replace(id, id.replace('6f', '7f')), 990)).toMatchObject({ reason: 'QR_SIGNATURE' }));
  it('rejects wrong key', () => expect(parseQr('x'.repeat(32), signDigitalQr(key, id, 1000), 990)).toMatchObject({ reason: 'QR_SIGNATURE' }));
  it('accepts printed card', () => expect(parseQr(key, `C1.${id}`)).toEqual({ kind: 'card', qrSecret: id }));
  it('rejects junk', () => expect(parseQr(key, 'hello')).toMatchObject({ kind: 'invalid' }));
});
