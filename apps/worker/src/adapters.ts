import { resolveContact } from '@skh/config';
import { randomUUID } from 'node:crypto';
import { createDecipheriv } from 'node:crypto';
import type { PrismaClient } from '@skh/database';
import nodemailer from 'nodemailer';
import { publicSiteUrl } from '@skh/config/dist/siteUrl';
import { relayPost, sealSmtp, smtpSecure, type RelaySmtp } from '@skh/config/dist/mailRelay';

export interface SendResult {
  /** SENT = accepted by provider; DELIVERED only when the provider confirms handset/inbox delivery; DEV_LOGGED = not sent externally. */
  status: 'SENT' | 'DELIVERED' | 'DEV_LOGGED';
  provider: string;
  providerMsgId?: string;
  segments?: number;
}
export class PermanentError extends Error {}
/**
 * The provider may already have accepted the message (timeout, dropped connection, unreadable answer) and has no
 * idempotency key, so sending again could reach the recipient twice. Never retried automatically; staff decide.
 */
export class UnknownResultError extends PermanentError {
  constructor(detail: string) { super(`SEND_RESULT_UNKNOWN: ${detail}`); }
}
/** Connection failures that happen before any request leaves this host: certainly not sent, safe to retry. */
const NOT_SENT = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT']);

/** key: stable idempotency key (the delivery id) so a retry after an ambiguous result is not sent twice by the relay. */
export interface Adapter { send(target: string, subject: string | null, body: string, key?: string): Promise<SendResult> }

/** GSM-7 messages: 160 chars / 153 per part. Unicode (Sinhala): 70 / 67 per part. */
export function smsSegments(text: string): number {
  const unicode = /[\u0080-￿]/.test(text);
  const [single, multi] = unicode ? [70, 67] : [160, 153];
  const len = [...text].length;
  return len <= single ? 1 : Math.ceil(len / multi);
}

class DevAdapter implements Adapter {
  constructor(private channel: string) {}
  async send(target: string, subject: string | null, body: string): Promise<SendResult> {
    // Never print secrets-bearing links in full in shared logs; show enough to test locally.
    if (process.env.NODE_ENV === 'production') console.log(`[DEV ${this.channel} — NOT DELIVERED] to=${target.slice(0, 3)}***${target.slice(-2)} chars=${body.length}`);
    else console.log(`[DEV ${this.channel} — NOT DELIVERED] to=${target}${subject ? ` subject="${subject}"` : ''}\n  ${body}`);
    return { status: 'DEV_LOGGED', provider: `dev-${this.channel.toLowerCase()}`, segments: this.channel === 'SMS' ? smsSegments(body) : undefined };
  }
}

/**
 * Notify.lk HTTP API (https://developer.notify.lk). Response "success" means the message was accepted,
 * which we record as SENT — not DELIVERED. PENDING LIVE VERIFICATION with real credentials.
 */
export class NotifyLkAdapter implements Adapter {
  constructor(private userId: string, private apiKey: string, private senderId: string) {}
  async send(target: string, _s: string | null, body: string): Promise<SendResult> {
    const to = target.replace(/^\+/, '');
    const qs = new URLSearchParams({ user_id: this.userId, api_key: this.apiKey, sender_id: this.senderId, to, message: body });
    if (/[\u0080-￿]/.test(body)) qs.set('type', 'unicode');
    let r: Response;
    try {
      r = await fetch(`https://app.notify.lk/api/v1/send?${qs}`, { method: 'GET', signal: AbortSignal.timeout(15_000) });
    } catch (e) {
      const cause = (e as { cause?: { code?: string; errors?: { code?: string }[] } }).cause;
      const code = cause?.code ?? cause?.errors?.[0]?.code ?? (e as Error).name;
      if (NOT_SENT.has(code)) throw new Error(`notify.lk unreachable: ${code}`);
      throw new UnknownResultError(`notify.lk ${code}`);
    }
    const json = (await r.json().catch(() => null)) as { status?: string; data?: unknown; message?: string } | null;
    if (r.ok && json?.status === 'success') return { status: 'SENT', provider: 'notify.lk', segments: smsSegments(body) };
    // A wrong key or rate limiting is refused before sending and says nothing about this message, so those are retried.
    if ([401, 403, 429].includes(r.status)) throw new Error(`notify.lk error: ${r.status} ${json?.message ?? ''}`);
    if (r.status >= 400 && r.status < 500 && r.status !== 408) throw new PermanentError(`notify.lk ${r.status}: ${json?.message ?? ''}`);
    // Only an explicit refusal proves that nothing was sent.
    if (json?.status === 'error') throw new Error(`notify.lk error: ${r.status} ${json.message ?? ''}`);
    throw new UnknownResultError(`notify.lk ${r.status}`);
  }
}

type SmtpCfg = { host: string; port: number; secure: boolean; user?: string; pass?: string; from: string; fromName?: string; replyTo?: string };
const envSmtp = (): SmtpCfg => ({ host: process.env.SMTP_HOST!, port: Number(process.env.SMTP_PORT ?? 587), secure: smtpSecure(process.env.SMTP_SECURE, Number(process.env.SMTP_PORT ?? 587)), user: process.env.SMTP_USER, pass: process.env.SMTP_PASS, from: process.env.SMTP_FROM!, fromName: process.env.SMTP_FROM_NAME, replyTo: process.env.SMTP_REPLY_TO });
class SmtpAdapter implements Adapter {
  private tx: ReturnType<typeof nodemailer.createTransport>;
  constructor(private c: SmtpCfg = envSmtp()) {
    this.tx = nodemailer.createTransport({ host: c.host, port: c.port, secure: c.secure, auth: c.user ? { user: c.user, pass: c.pass } : undefined });
  }
  async send(target: string, subject: string | null, body: string): Promise<SendResult> {
    const from = `"${this.c.fromName ?? 'Sipsara Knowledge Hub'}" <${this.c.from}>`;
    const info = await this.tx.sendMail({ from, to: target, replyTo: this.c.replyTo, subject: subject ?? 'Sipsara Knowledge Hub', text: body, html: emailHtml(subject ?? '', body) });
    return { status: 'SENT', provider: 'smtp', providerMsgId: info.messageId };
  }
}

/** Saved SMTP settings but no Vercel email service configured: keep messages queued (retryable) instead of connecting from Render. */
export class RelayMissingAdapter implements Adapter {
  async send(): Promise<never> { throw new Error('EMAIL_RELAY_NOT_CONFIGURED'); }
}

/** Saved settings exist but cannot be read (e.g. a wrong encryption key): keep messages queued instead of logging them as done. */
class UnreadableSettingsAdapter implements Adapter {
  constructor(private kind: string) {}
  async send(): Promise<never> { throw new Error(`${this.kind}_SETTINGS_UNREADABLE`); }
}

/** Email through the Vercel email service (signed HTTPS). Render never opens SMTP connections itself. */
export class RelayEmailAdapter implements Adapter {
  constructor(private url: string, private secret: string, private smtp: RelaySmtp) {}
  async send(target: string, subject: string | null, body: string, key?: string): Promise<SendResult> {
    const s = subject ?? 'Sipsara Knowledge Hub';
    const r = await relayPost(this.url, this.secret, 'send', { id: key ?? `adhoc-${randomUUID()}`, to: target, subject: s, text: body, html: emailHtml(s, body), smtp: sealSmtp(this.secret, this.smtp) });
    if (r.ok) return { status: 'SENT', provider: 'smtp-via-vercel', providerMsgId: r.messageId };
    const why = `email relay ${r.status} ${r.code ?? ''}`.trim();
    if (r.permanent || r.code === 'BAD_RECIPIENT' || r.code === 'BAD_CONTENT') throw new PermanentError(why);
    throw new Error(why);
  }
}

/** Expo Push API. A ticket "ok" means accepted by Expo, recorded as SENT. */
class ExpoPushAdapter implements Adapter {
  async send(target: string, subject: string | null, body: string): Promise<SendResult> {
    const r = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST', headers: { 'content-type': 'application/json', ...(process.env.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {}) },
      body: JSON.stringify({ to: target, title: subject ?? undefined, body, sound: 'default' }), signal: AbortSignal.timeout(15_000),
    });
    const json = (await r.json()) as { data?: { status: string; id?: string; message?: string; details?: { error?: string } } };
    if (json.data?.status !== 'ok') {
      if (json.data?.details?.error === 'DeviceNotRegistered') throw new PermanentError('DeviceNotRegistered');
      throw new Error(`expo push: ${json.data?.message ?? r.status}`);
    }
    return { status: 'SENT', provider: 'expo', providerMsgId: json.data.id };
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const SITE = () => publicSiteUrl();
/**
 * Branded, mobile-friendly HTML email (purple + gold). The first link in the message becomes the action button;
 * the plain-text body is always sent alongside. Contact details are the institute's verified ones only.
 */
export function emailHtml(subject: string, body: string) {
  const site = SITE();
  const first = body.match(/https?:\/\/[^\s]+/)?.[0]?.replace(/[.,)]+$/, '');
  const text = esc(body).replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" style="color:#512DA8;word-break:break-all">$1</a>').replace(/\n/g, '<br>');
  const button = first
    ? `<tr><td style="padding:4px 28px 24px"><a href="${esc(first)}" style="display:inline-block;background:#512DA8;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;border-bottom:3px solid #FFC107">${/reset|password|මුරපද/i.test(subject) ? 'Open secure link · සබැඳිය විවෘත කරන්න' : 'Open · විවෘත කරන්න'}</a></td></tr>`
    : '';
  return `<!doctype html><html lang="si"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#F5F0FF;font-family:'Noto Sans Sinhala','Iskoola Pota',Inter,Arial,sans-serif;color:#211831">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F0FF"><tr><td align="center" style="padding:20px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#310D70;padding:18px 28px;border-bottom:4px solid #FFC107">
<img src="${site}/brand/logo.png" width="44" height="44" alt="" style="vertical-align:middle;border-radius:10px;background:#fff">
<span style="color:#FFC107;font-weight:700;font-size:17px;vertical-align:middle;margin-left:10px">Sipsara Knowledge Hub · සිප්සාරා</span></td></tr>
<tr><td style="padding:26px 28px 8px"><h1 style="margin:0 0 14px;color:#512DA8;font-size:20px;line-height:1.35">${esc(subject)}</h1>
<p style="margin:0 0 18px;font-size:16px;line-height:1.7">${text}</p></td></tr>
${button}
<tr><td style="padding:16px 28px;background:#FAF7FF;border-top:1px solid #EEE7FA;color:#655C73;font-size:13px;line-height:1.6">
<b style="color:#310D70">හීන විතරක් අරන් එන්න</b><br>
${footerLine()}
<a href="${site}" style="color:#512DA8">${site.replace(/^https?:\/\//, '')}</a><br>
<span style="font-size:12px">This is an automated message from Sipsara Knowledge Hub. · මෙය ස්වයංක්‍රීය පණිවිඩයකි.</span></td></tr>
</table></td></tr></table></body></html>`;
}

function decrypt(blob: string): string {
  const k = Buffer.from(process.env.APP_ENCRYPTION_KEY ?? '', 'base64');
  if (k.length !== 32) throw new Error('APP_ENCRYPTION_KEY must be 32 bytes base64');
  const [iv, tag, data] = blob.split('.').map((x) => Buffer.from(x, 'base64'));
  const d = createDecipheriv('aes-256-gcm', k, iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
}

/**
 * Adapters from enabled integration settings saved by an administrator (encrypted), falling back to environment
 * variables, then to clearly labelled development adapters. Re-read periodically so changes apply without a restart.
 * Throws when the settings cannot be read from the database: falling back to a development adapter there would
 * record real messages as finished without sending them.
 */
/** Institute contact for the email footer, from Settings → General (institute.contact). */
let footer: { address?: string; phone?: string; email?: string } = {};
function footerLine(): string {
  const parts: string[] = [];
  if (footer.address) parts.push(esc(footer.address));
  if (footer.phone) parts.push(`<a href="tel:${esc(footer.phone.replace(/\s+/g, ''))}" style="color:#512DA8">${esc(footer.phone)}</a>`);
  if (footer.email) parts.push(`<a href="mailto:${esc(footer.email)}" style="color:#512DA8">${esc(footer.email)}</a>`);
  return parts.length ? parts.join(' · ') + '<br>' : '';
}

export async function loadAdapters(db: PrismaClient): Promise<Record<'EMAIL' | 'SMS' | 'PUSH', Adapter>> {
  const base = buildAdapters();
  try {
    const row = await db.systemSetting.findUnique({ where: { key: 'institute.contact' } });
    const c = resolveContact(row?.value);
    footer = { address: c.address, phone: c.phone, email: c.email };
  } catch { /* keep previous footer */ }
  const unreadable = new Set<string>();
  const secretsOf = (r: { kind: string; secretsEnc: string | null }) => {
    try { return JSON.parse(decrypt(r.secretsEnc!)) as Record<string, string>; }
    catch (e) { unreadable.add(r.kind); console.error(`integration ${r.kind}: saved settings cannot be read: ${(e as Error).message}`); return null; }
  };
  const rows = await db.integrationConfig.findMany({ where: { kind: { in: ['SMS', 'SMTP', 'EMAIL_RELAY'] }, isEnabled: true, secretsEnc: { not: null } } });
  const relay = rows.find((r) => r.kind === 'EMAIL_RELAY');
  const relayCfg = relay ? { url: String((relay.publicConfig as Record<string, string> | null)?.url ?? ''), secret: secretsOf(relay)?.secret } : null;
  for (const r of rows) {
    const pub = (r.publicConfig ?? {}) as Record<string, string>;
    // Test (sandbox) mode means nothing is sent to real phones: messages are only logged.
    if (r.kind === 'SMS' && r.isSandbox) { base.SMS = new DevAdapter('SMS'); continue; }
    // Test (sandbox) mode for email: messages are logged, not sent.
    if (r.kind === 'SMTP' && r.isSandbox) { base.EMAIL = new DevAdapter('EMAIL'); continue; }
    if (r.kind === 'EMAIL_RELAY') continue;
    const sec = secretsOf(r);
    if (!sec) { base[r.kind === 'SMS' ? 'SMS' : 'EMAIL'] = new UnreadableSettingsAdapter(r.kind); continue; }
    if (r.kind === 'SMS' && r.provider === 'notifylk' && pub.userId && sec.apiKey && pub.senderId) base.SMS = new NotifyLkAdapter(pub.userId, sec.apiKey, pub.senderId);
    if (r.kind === 'SMTP' && pub.host && pub.from) {
      const cfg = { host: pub.host, port: Number(pub.port ?? 587), secure: smtpSecure(pub.secure, Number(pub.port ?? 587)), user: pub.user, pass: sec.pass, from: pub.from, fromName: pub.fromName, replyTo: pub.replyTo };
      // Saved settings are only ever sent through the Vercel email service; the API host never opens SMTP itself.
      base.EMAIL = relayCfg?.url && relayCfg.secret ? new RelayEmailAdapter(relayCfg.url, relayCfg.secret, cfg) : unreadable.has('EMAIL_RELAY') ? new UnreadableSettingsAdapter('EMAIL_RELAY') : new RelayMissingAdapter();
    }
  }
  return base;
}

export function buildAdapters(): Record<'EMAIL' | 'SMS' | 'PUSH', Adapter> {
  const sms = process.env.SMS_PROVIDER === 'notifylk' && process.env.NOTIFYLK_USER_ID && process.env.NOTIFYLK_API_KEY && process.env.NOTIFYLK_SENDER_ID
    ? new NotifyLkAdapter(process.env.NOTIFYLK_USER_ID, process.env.NOTIFYLK_API_KEY, process.env.NOTIFYLK_SENDER_ID) : new DevAdapter('SMS');
  const email = process.env.SMTP_HOST && process.env.SMTP_FROM ? new SmtpAdapter() : new DevAdapter('EMAIL');
  const push = process.env.PUSH_PROVIDER === 'expo' ? new ExpoPushAdapter() : new DevAdapter('PUSH');
  if (process.env.NODE_ENV === 'production') {
    for (const [k, a] of Object.entries({ sms, email, push })) if (a instanceof DevAdapter) console.warn(`WARNING: ${k} has no provider configured — messages will be DEV_LOGGED, not delivered.`);
  }
  return { SMS: sms, EMAIL: email, PUSH: push };
}
