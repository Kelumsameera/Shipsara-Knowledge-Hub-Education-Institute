import { describe, it, expect } from 'vitest';
import { normalizeLkPhone, isLkMobile, parseMoney, formatMoney, scanSchema } from '../src';

describe('phone', () => {
  it.each([['071 234 5678', '+94712345678'], ['+94712345678', '+94712345678'], ['94712345678', '+94712345678'], ['0112345678', '+94112345678']])('%s', (i, o) => expect(normalizeLkPhone(i)).toBe(o));
  it('rejects junk', () => { expect(normalizeLkPhone('12345')).toBeNull(); expect(normalizeLkPhone('0012345678')).toBeNull(); });
  it('detects mobile', () => { expect(isLkMobile('+94712345678')).toBe(true); expect(isLkMobile('+94112345678')).toBe(false); });
});
describe('money', () => {
  it('parses without floats', () => { expect(parseMoney('1500')).toBe(150000); expect(parseMoney('0.1')).toBe(10); expect(parseMoney('19.99')).toBe(1999); });
  it('rejects bad', () => expect(() => parseMoney('1.234')).toThrow());
  it('formats', () => expect(formatMoney(150050)).toBe('Rs. 1,500.50'));
});
describe('scan', () => {
  it('needs qr or id', () => expect(scanSchema.safeParse({ sessionId: crypto.randomUUID(), direction: 'IN', idempotencyKey: 'abcdefgh', deviceTime: new Date() }).success).toBe(false));
});
