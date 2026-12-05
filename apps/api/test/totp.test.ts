import { describe, it, expect } from 'vitest';
import { totp, verifyTotp, base32Encode } from '../src/modules/auth/totp';

describe('TOTP (RFC 6238 SHA1 vector)', () => {
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  it('matches RFC test vector at T=59', () => expect(totp(secret, 59_000)).toBe('287082'));
  it('matches RFC test vector at T=1111111109', () => expect(totp(secret, 1111111109_000)).toBe('081804'));
  it('verifies with drift', () => expect(verifyTotp(secret, totp(secret, 1_000_000), 1_030_000)).toBe(true));
  it('rejects wrong code', () => expect(verifyTotp(secret, '000000', 59_000)).toBe(false));
});
