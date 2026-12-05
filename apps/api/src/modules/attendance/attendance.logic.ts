import { hmac, safeEqual } from '../../common/core';

export type Summary = { status: string; checkInAt: Date | null; checkOutAt: Date | null } | null;

export type Decision =
  | { ok: true; status: string; checkInAt: Date | null; checkOutAt: Date | null; eventType: 'CHECK_IN' | 'CHECK_OUT' }
  | { ok: false; code: 'DUPLICATE_CHECK_IN' | 'NOT_CHECKED_IN' | 'ALREADY_CHECKED_OUT' | 'TOO_SOON' };

/** Minimum gap between check-in and check-out so an accidental double scan can't produce a check-out. */
export const MIN_STAY_MS = 2 * 60_000;

/**
 * Pure attendance transition. `at` is when the scan happened (device time, clamped by caller).
 * Late = check-in after start + grace. Early departure = check-out before end.
 */
export function decide(prev: Summary, direction: 'IN' | 'OUT', at: Date, session: { startsAt: Date; endsAt: Date }, graceMinutes: number): Decision {
  if (direction === 'IN') {
    if (prev?.checkInAt) return { ok: false, code: 'DUPLICATE_CHECK_IN' };
    const late = at.getTime() > session.startsAt.getTime() + graceMinutes * 60_000;
    return { ok: true, eventType: 'CHECK_IN', status: late ? 'LATE' : 'CHECKED_IN', checkInAt: at, checkOutAt: null };
  }
  if (!prev?.checkInAt) return { ok: false, code: 'NOT_CHECKED_IN' };
  if (prev.checkOutAt) return { ok: false, code: 'ALREADY_CHECKED_OUT' };
  if (at.getTime() - prev.checkInAt.getTime() < MIN_STAY_MS) return { ok: false, code: 'TOO_SOON' };
  const early = at.getTime() < session.endsAt.getTime() - 5 * 60_000;
  return { ok: true, eventType: 'CHECK_OUT', status: early ? 'EARLY_DEPARTURE' : 'CHECKED_OUT', checkInAt: prev.checkInAt, checkOutAt: at };
}

/** Final status once a session closes: PRESENT/LATE kept, missing check-outs flagged. */
export function finalize(s: Summary): string {
  if (!s || !s.checkInAt) return 'ABSENT';
  if (!s.checkOutAt) return 'MISSING_CHECKOUT';
  return s.status === 'CHECKED_OUT' ? 'PRESENT' : s.status;
}

// ── QR formats ─────────────────────────────────────────
// Digital (app): D1.<qrSecret>.<expEpochSec>.<sig>   — short-lived, signed
// Printed card:  C1.<qrSecret>                        — opaque, no personal data
export function signDigitalQr(secret: string, qrSecret: string, expSec: number) {
  return `D1.${qrSecret}.${expSec}.${hmac(secret, `${qrSecret}.${expSec}`)}`;
}

export type ParsedQr = { kind: 'digital' | 'card'; qrSecret: string } | { kind: 'invalid'; reason: string };

export function parseQr(secret: string, raw: string, nowSec = Math.floor(Date.now() / 1000), offlineToleranceSec = 0): ParsedQr {
  const parts = raw.trim().split('.');
  if (parts[0] === 'C1' && parts.length === 2 && /^[0-9a-f-]{36}$/i.test(parts[1])) return { kind: 'card', qrSecret: parts[1] };
  if (parts[0] === 'D1' && parts.length === 4) {
    const [, qrSecret, exp, sig] = parts;
    if (!safeEqual(sig, hmac(secret, `${qrSecret}.${exp}`))) return { kind: 'invalid', reason: 'QR_SIGNATURE' };
    if (Number(exp) + offlineToleranceSec < nowSec) return { kind: 'invalid', reason: 'QR_EXPIRED' };
    return { kind: 'digital', qrSecret };
  }
  return { kind: 'invalid', reason: 'QR_FORMAT' };
}
