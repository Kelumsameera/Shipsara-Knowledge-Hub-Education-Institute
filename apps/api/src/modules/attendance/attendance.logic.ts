import { hmac, safeEqual } from '../../common/core';

/** Server-side QR signing key. Never sent to clients. */
export function qrKey() {
  const k = process.env.QR_SIGNING_SECRET;
  if (!k || k.length < 32) throw new Error('QR_SIGNING_SECRET must be at least 32 chars');
  return k;
}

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
    return { ok: true, eventType: 'CHECK_IN', status: isLate(at, session.startsAt, graceMinutes) ? 'LATE' : 'CHECKED_IN', checkInAt: at, checkOutAt: null };
  }
  if (!prev?.checkInAt) return { ok: false, code: 'NOT_CHECKED_IN' };
  if (prev.checkOutAt) return { ok: false, code: 'ALREADY_CHECKED_OUT' };
  if (at.getTime() - prev.checkInAt.getTime() < MIN_STAY_MS) return { ok: false, code: 'TOO_SOON' };
  const early = at.getTime() < session.endsAt.getTime() - 5 * 60_000;
  return { ok: true, eventType: 'CHECK_OUT', status: early ? 'EARLY_DEPARTURE' : 'CHECKED_OUT', checkInAt: prev.checkInAt, checkOutAt: at };
}

export const isLate = (checkIn: Date, startsAt: Date, graceMinutes: number) => checkIn.getTime() > startsAt.getTime() + graceMinutes * 60_000;

export function durationMinutes(checkInAt?: Date | null, checkOutAt?: Date | null): number | null {
  if (!checkInAt || !checkOutAt) return null;
  const diff = checkOutAt.getTime() - checkInAt.getTime();
  return diff >= 0 ? Math.round(diff / 60_000) : null;
}

const QR_SOURCES = new Set(['QR_DIGITAL', 'QR_CARD', 'OFFLINE_SYNC']);
const MANUAL_SOURCES = new Set(['MANUAL_ID', 'CORRECTION']);
const MANUAL_TYPES = new Set(['MANUAL_CHECK_IN', 'MANUAL_CHECK_OUT', 'CORRECTION', 'MARK_ABSENT', 'MARK_EXCUSED']);

export function deriveAttendanceSource(events: Array<{ type: string; source: string }>): {
  source: 'QR' | 'MANUAL' | 'MIXED' | null;
  hasQrRecord: boolean;
  hasManualRecord: boolean;
} {
  let hasQr = false;
  let hasManual = false;
  for (const e of events) {
    if (QR_SOURCES.has(e.source)) hasQr = true;
    if (MANUAL_SOURCES.has(e.source) || MANUAL_TYPES.has(e.type)) hasManual = true;
  }
  const source = hasQr && hasManual ? 'MIXED' : hasQr ? 'QR' : hasManual ? 'MANUAL' : null;
  return { source, hasQrRecord: hasQr, hasManualRecord: hasManual };
}

export function evaluateManualTimes(
  checkInAt: Date | null,
  checkOutAt: Date | null,
  session: { startsAt: Date; endsAt: Date },
  graceMinutes: number,
): { status: 'PRESENT' | 'LATE' | 'EARLY_DEPARTURE' | 'CHECKED_IN'; durationMinutes: number | null } {
  const late = checkInAt ? isLate(checkInAt, session.startsAt, graceMinutes) : false;
  if (checkInAt && checkOutAt) {
    const early = checkOutAt.getTime() < session.endsAt.getTime() - 5 * 60_000;
    return {
      status: late ? 'LATE' : early ? 'EARLY_DEPARTURE' : 'PRESENT',
      durationMinutes: durationMinutes(checkInAt, checkOutAt),
    };
  }
  return {
    status: late ? 'LATE' : 'CHECKED_IN',
    durationMinutes: null,
  };
}

/** Final status once a session closes: PRESENT/LATE kept, missing check-outs flagged. The check-out scan replaced LATE, so it is worked out again from the check-in time. */
export function finalize(s: Summary, session: { startsAt: Date }, graceMinutes: number): string {
  if (!s) return 'ABSENT';
  if (!s.checkInAt) {
    if (['PRESENT', 'LATE', 'ABSENT', 'EXCUSED'].includes(s.status)) return s.status;
    return 'ABSENT';
  }
  if (!s.checkOutAt) return 'MISSING_CHECKOUT';
  if (s.status !== 'CHECKED_OUT') return s.status;
  return isLate(s.checkInAt, session.startsAt, graceMinutes) ? 'LATE' : 'PRESENT';
}

// ── QR formats ─────────────────────────────────────────
// Digital (app): D1.S.<studentId>.<expEpochSec>.<sig> — short-lived, signed. The signature also covers the card secret,
//                which is never in the code: a photo of the screen cannot be turned into a lasting card, and
//                reissuing the card cancels it. Installed scanners recognise a QR by "D1.", so the prefix must stay.
// Digital (old): D1.<qrSecret>.<expEpochSec>.<sig>     — no longer issued; still read so queued offline scans can sync
// Printed card:  C1.<qrSecret>                         — opaque, no personal data
const digitalSig = (secret: string, studentId: string, qrSecret: string, exp: string | number) => hmac(secret, `S.${studentId}.${qrSecret}.${exp}`);
export function signDigitalQr(secret: string, studentId: string, qrSecret: string, expSec: number) {
  return `D1.S.${studentId}.${expSec}.${digitalSig(secret, studentId, qrSecret, expSec)}`;
}

/** 'student' codes are not trusted until verifyDigitalQr() has checked them against that student's card secret. */
export type ParsedQr = { kind: 'digital' | 'card'; qrSecret: string } | { kind: 'student'; studentId: string; exp: string; sig: string } | { kind: 'invalid'; reason: string };

/** Signature and expiry of a 'student' code. `atSec` is when it was scanned. Returns the refusal reason, or null when valid. */
export function verifyDigitalQr(secret: string, p: { studentId: string; exp: string; sig: string }, qrSecret: string, atSec: number, toleranceSec: number): 'QR_SIGNATURE' | 'QR_EXPIRED' | null {
  if (!safeEqual(p.sig, digitalSig(secret, p.studentId, qrSecret, p.exp))) return 'QR_SIGNATURE';
  return Number(p.exp) + toleranceSec < atSec ? 'QR_EXPIRED' : null;
}

export function parseQr(secret: string, raw: string, nowSec = Math.floor(Date.now() / 1000), offlineToleranceSec = 0): ParsedQr {
  const parts = raw.trim().split('.');
  if (parts[0] === 'D1' && parts[1] === 'S' && parts.length === 5) return { kind: 'student', studentId: parts[2], exp: parts[3], sig: parts[4] };
  if (parts[0] === 'C1' && parts.length === 2 && /^[0-9a-f-]{36}$/i.test(parts[1])) return { kind: 'card', qrSecret: parts[1] };
  if (parts[0] === 'D1' && parts.length === 4) {
    const [, qrSecret, exp, sig] = parts;
    if (!safeEqual(sig, hmac(secret, `${qrSecret}.${exp}`))) return { kind: 'invalid', reason: 'QR_SIGNATURE' };
    if (Number(exp) + offlineToleranceSec < nowSec) return { kind: 'invalid', reason: 'QR_EXPIRED' };
    return { kind: 'digital', qrSecret };
  }
  return { kind: 'invalid', reason: 'QR_FORMAT' };
}
