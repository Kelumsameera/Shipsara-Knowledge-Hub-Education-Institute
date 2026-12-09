/**
 * Signed, encrypted server-to-server protocol between the Render API/worker and the
 * Vercel email service (apps/web/app/api/internal/email/*).
 *
 * - One shared secret (EMAIL_RELAY_SECRET on Vercel; encrypted IntegrationConfig 'EMAIL_RELAY' on Render).
 * - Separate keys are derived for signing and for sealing SMTP settings (HKDF-SHA256).
 * - Body is signed with HMAC-SHA256 over `${timestamp}.${body}`; requests older/newer than 5 min are rejected.
 * - SMTP settings travel AES-256-GCM sealed, so the encrypted IntegrationConfig in the database stays the
 *   single source of truth and the app's master encryption key never leaves Render.
 */
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'crypto';

export const RELAY_MAX_SKEW_MS = 5 * 60_000;
export type RelaySmtp = { host: string; port: number; secure: boolean; user?: string; pass?: string; from: string; fromName?: string; replyTo?: string };
export type RelaySend = { id: string; to: string; subject: string; text: string; html?: string; smtp: string };
export type RelayTest = { smtp: string };

const derive = (secret: string, label: string) => Buffer.from(hkdfSync('sha256', Buffer.from(secret, 'utf8'), Buffer.alloc(0), `sipsara-mail-relay:${label}`, 32));

export function relaySign(secret: string, ts: number, body: string): string {
  return createHmac('sha256', derive(secret, 'sign')).update(`${ts}.${body}`).digest('hex');
}

/** Returns null when valid, otherwise a short reason code. */
export function relayVerify(secret: string, ts: string | null, sig: string | null, body: string, now = Date.now()): string | null {
  if (!secret || secret.length < 32) return 'NOT_CONFIGURED';
  if (!ts || !sig || !/^\d{10,16}$/.test(ts) || !/^[0-9a-f]{64}$/.test(sig)) return 'UNSIGNED';
  if (Math.abs(now - Number(ts)) > RELAY_MAX_SKEW_MS) return 'EXPIRED';
  const want = Buffer.from(relaySign(secret, Number(ts), body), 'hex');
  return timingSafeEqual(want, Buffer.from(sig, 'hex')) ? null : 'BAD_SIGNATURE';
}

export function sealSmtp(secret: string, cfg: RelaySmtp): string {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', derive(secret, 'smtp'), iv);
  const data = Buffer.concat([c.update(JSON.stringify(cfg), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}

export function openSmtp(secret: string, sealed: string): RelaySmtp {
  const [iv, tag, data] = sealed.split('.').map((s) => Buffer.from(s, 'base64'));
  const d = createDecipheriv('aes-256-gcm', derive(secret, 'smtp'), iv);
  d.setAuthTag(tag);
  return JSON.parse(Buffer.concat([d.update(data), d.final()]).toString('utf8')) as RelaySmtp;
}

/** One plain address, no display name or header injection. */
export const isRelayRecipient = (to: string) => to.length <= 254 && /^[^\s@<>,;"']+@[^\s@<>,;"']+\.[A-Za-z]{2,}$/.test(to);

/**
 * Implicit TLS (TLS from the first byte) or STARTTLS. The port decides for the standard ports:
 * 465 is implicit TLS; 587/25/2525 always use STARTTLS (and the transport requires the upgrade).
 * Only non-standard ports fall back to the form's TLS value (True/yes/1 accepted).
 */
export const smtpSecure = (secure: unknown, port: number) =>
  port === 465 ? true : [25, 587, 2525].includes(port) ? false : /^(true|yes|1)$/i.test(String(secure ?? '').trim());

/** Map nodemailer/network errors to stable codes for the admin UI. */
export function classifySmtpError(e: { code?: string; responseCode?: number; message?: string }): string {
  const code = e.code ?? '', msg = e.message ?? '';
  if (code === 'EAUTH' || e.responseCode === 535 || e.responseCode === 534) return 'AUTH_FAILED';
  if (code === 'EDNS' || /ENOTFOUND|EAI_AGAIN/.test(msg)) return 'DNS_FAILED';
  if (code === 'ETIMEDOUT' || /timeout/i.test(msg)) return 'TIMEOUT';
  if (code === 'ETLS' || /SSL|TLS|certificate|wrong version/i.test(msg)) return 'TLS_FAILED';
  if (code === 'ECONNREFUSED' || code === 'ESOCKET' || code === 'ECONNECTION') return 'CONNECTION_FAILED';
  if (e.responseCode && e.responseCode >= 500) return 'REJECTED';
  return 'SEND_FAILED';
}

export type RelayResult = { ok: boolean; code?: string; detail?: string; messageId?: string; permanent?: boolean; duplicate?: boolean; status: number };

/** Render side: POST a signed request to the Vercel email service. Always awaits the SMTP outcome. */
export async function relayPost(baseUrl: string, secret: string, path: 'send' | 'test', payload: RelaySend | RelayTest, timeoutMs = 45_000): Promise<RelayResult> {
  const body = JSON.stringify(payload), ts = Date.now();
  const r = await fetch(`${baseUrl.replace(/\/$/, '')}/api/internal/email/${path}`, {
    method: 'POST', body, signal: AbortSignal.timeout(timeoutMs),
    headers: { 'content-type': 'application/json', 'x-skh-timestamp': String(ts), 'x-skh-signature': relaySign(secret, ts, body) },
  });
  const j = (await r.json().catch(() => ({}))) as Omit<RelayResult, 'status'>;
  return { ...j, ok: r.ok && j.ok === true, status: r.status };
}
