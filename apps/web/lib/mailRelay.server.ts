import nodemailer from 'nodemailer';
import { relayVerify, openSmtp, classifySmtpError, type RelaySmtp } from '@skh/config/src/mailRelay';

/** Server-only email transport. Reachable only with a valid HMAC signature from the Render API/worker. */
const secret = () => process.env.EMAIL_RELAY_SECRET ?? '';

// Best-effort per-instance protections. The worker's database rows remain the durable record.
const seenSigs = new Map<string, number>();
const sentIds = new Map<string, { at: number; messageId?: string }>();
let window = { start: Date.now(), count: 0 };
const RATE_PER_MIN = 120;

function sweep(now: number) {
  for (const [k, t] of seenSigs) if (now - t > 10 * 60_000) seenSigs.delete(k);
  for (const [k, v] of sentIds) if (now - v.at > 24 * 3600_000) sentIds.delete(k);
}

export type Verified<T> = { ok: true; body: T; smtp: RelaySmtp } | { ok: false; status: number; code: string };

export async function verifyRelayRequest<T extends { smtp: string }>(req: Request): Promise<Verified<T>> {
  const raw = await req.text();
  if (raw.length > 512_000) return { ok: false, status: 413, code: 'TOO_LARGE' };
  const sig = req.headers.get('x-skh-signature'), ts = req.headers.get('x-skh-timestamp');
  const why = relayVerify(secret(), ts, sig, raw);
  if (why) return { ok: false, status: why === 'NOT_CONFIGURED' ? 503 : 401, code: why };
  const now = Date.now();
  sweep(now);
  if (seenSigs.has(sig!)) return { ok: false, status: 409, code: 'REPLAYED' };
  seenSigs.set(sig!, now);
  if (now - window.start > 60_000) window = { start: now, count: 0 };
  if (++window.count > RATE_PER_MIN) return { ok: false, status: 429, code: 'RATE_LIMITED' };
  let body: T, smtp: RelaySmtp;
  try { body = JSON.parse(raw) as T; smtp = openSmtp(secret(), body.smtp); }
  catch { return { ok: false, status: 400, code: 'BAD_REQUEST' }; }
  if (!smtp?.host || !smtp.from || !Number.isInteger(smtp.port)) return { ok: false, status: 400, code: 'BAD_SMTP_CONFIG' };
  return { ok: true, body, smtp };
}

export const transport = (c: RelaySmtp) => nodemailer.createTransport({
  host: c.host, port: c.port, secure: c.secure, requireTLS: !c.secure,
  auth: c.user ? { user: c.user, pass: c.pass } : undefined,
  connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
});

export const idempotency = {
  get: (id: string) => sentIds.get(id),
  set: (id: string, messageId?: string) => sentIds.set(id, { at: Date.now(), messageId }),
};

export const errorCode = (e: unknown) => classifySmtpError(e as { code?: string; responseCode?: number; message?: string });
export const log = (event: string, data: Record<string, unknown>) => console.log(JSON.stringify({ t: new Date().toISOString(), svc: 'email-relay', event, ...data }));
