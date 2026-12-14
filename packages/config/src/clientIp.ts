/**
 * Signed visitor address, passed from the website's middleware to the API.
 *
 * The API sits behind the website's rewrite, so the address it sees is a proxy shared by many visitors. The
 * website knows the real one (its host sets `x-forwarded-for` and overwrites anything the visitor sent).
 * It forwards that address signed with a key derived from EMAIL_RELAY_SECRET, the secret both sides already
 * share, so a request sent straight to the API cannot pretend to come from another address.
 */
import { createHmac, hkdfSync, timingSafeEqual } from 'crypto';
import { isIP } from 'net';

export const CLIENT_IP_HEADER = 'x-skh-client-ip';
const MAX_SKEW_MS = 5 * 60_000;

const mac = (secret: string, ip: string, ts: number) =>
  createHmac('sha256', Buffer.from(hkdfSync('sha256', Buffer.from(secret, 'utf8'), Buffer.alloc(0), 'sipsara-client-ip', 32))).update(`${ts}|${ip}`).digest('hex');

/** Header value `<ip>;<timestamp>;<signature>`, or null when there is no usable secret or address. */
export function signClientIp(secret: string | undefined, ip: string | null | undefined, now = Date.now()): string | null {
  const addr = ip?.trim();
  if (!secret || secret.length < 32 || !addr || !isIP(addr)) return null;
  return `${addr};${now};${mac(secret, addr, now)}`;
}

/** The address when the signature is valid and recent, otherwise null. */
export function verifyClientIp(secret: string | undefined, header: string | undefined, now = Date.now()): string | null {
  if (!secret || secret.length < 32 || !header) return null;
  const [ip, ts, sig] = header.split(';');
  if (!ip || !isIP(ip) || !/^\d{10,16}$/.test(ts ?? '') || !/^[0-9a-f]{64}$/.test(sig ?? '')) return null;
  if (Math.abs(now - Number(ts)) > MAX_SKEW_MS) return null;
  return timingSafeEqual(Buffer.from(mac(secret, ip, Number(ts)), 'hex'), Buffer.from(sig, 'hex')) ? ip : null;
}
