import { expect, test } from 'vitest';
import { signClientIp, verifyClientIp } from '@skh/config/dist/clientIp';

const secret = 's'.repeat(40);
test('a signed visitor address is accepted', () => {
  expect(verifyClientIp(secret, signClientIp(secret, '203.0.113.7')!)).toBe('203.0.113.7');
  expect(verifyClientIp(secret, signClientIp(secret, '2001:db8::1')!)).toBe('2001:db8::1');
});
test('another secret, an altered address or an old header is refused', () => {
  const h = signClientIp(secret, '203.0.113.7')!;
  expect(verifyClientIp('t'.repeat(40), h)).toBe(null);
  expect(verifyClientIp(secret, h.replace('203.0.113.7', '203.0.113.8'))).toBe(null);
  expect(verifyClientIp(secret, signClientIp(secret, '203.0.113.7', Date.now() - 600_000)!)).toBe(null);
  expect(verifyClientIp(secret, 'garbage')).toBe(null);
});
test('nothing is signed without a strong secret and a real address', () => {
  expect(signClientIp('short', '203.0.113.7')).toBe(null);
  expect(signClientIp(undefined, '203.0.113.7')).toBe(null);
  expect(signClientIp(secret, 'evil;header')).toBe(null);
});
