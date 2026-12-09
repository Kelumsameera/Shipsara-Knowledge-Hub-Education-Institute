import { createDecipheriv } from 'node:crypto';
import type { PrismaClient } from '@skh/database';
import nodemailer from 'nodemailer';
import { relayPost, sealSmtp, smtpSecure, type RelaySmtp } from '@skh/config/dist/mailRelay';

export interface SendResult {
  /** SENT = accepted by provider; DELIVERED only when the provider confirms handset/inbox delivery; DEV_LOGGED = not sent externally. */
  status: 'SENT' | 'DELIVERED' | 'DEV_LOGGED';
  provider: string;
  providerMsgId?: string;
  segments?: number;
}
export class PermanentError extends Error {}

/** key: stable idempotency key (the delivery id) so a retry after an ambiguous result is not sent twice by the relay. */
export interface Adapter { send(target: string, subject: string | null, body: string, key?: string): Promise<SendResult> }

/** GSM-7 messages: 160 chars / 153 per part. Unicode (Sinhala): 70 / 67 per part. */
export function smsSegments(text: string): number {
  const unicode = /[^\x00-\x7F]/.test(text);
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
class NotifyLkAdapter implements Adapter {
  constructor(private userId: string, private apiKey: string, private senderId: string) {}
  async send(target: string, _s: string | null, body: string): Promise<SendResult> {
    const to = target.replace(/^\+/, '');
    const qs = new URLSearchParams({ user_id: this.userId, api_key: this.apiKey, sender_id: this.senderId, to, message: body });
    if (/[^\x00-\x7F]/.test(body)) qs.set('type', 'unicode');
    const r = await fetch(`https://app.notify.lk/api/v1/send?${qs}`, { method: 'GET', signal: AbortSignal.timeout(15_000) });
    const json = (await r.json().catch(() => ({}))) as { status?: string; data?: unknown; message?: string };
    if (r.status >= 400 && r.status < 500) throw new PermanentError(`notify.lk ${r.status}: ${json.message ?? ''}`);
    if (!r.ok || json.status !== 'success') throw new Error(`notify.lk error: ${r.status} ${json.message ?? json.status ?? ''}`);
    return { status: 'SENT', provider: 'notify.lk', segments: smsSegments(body) };
  }
}

type SmtpCfg = { host: string; port: number; secure: boolean; user?: string; pass?: string; from: string; fromName?: string; replyTo?: string };
const envSmtp = (): SmtpCfg => ({ host: process.env.SMTP_HOST!, port: Number(process.env.SMTP_PORT ?? 587), secure: /^(true|yes|1)$/i.test(process.env.SMTP_SECURE ?? '') || Number(process.env.SMTP_PORT) === 465, user: process.env.SMTP_USER, pass: process.env.SMTP_PASS, from: process.env.SMTP_FROM!, fromName: process.env.SMTP_FROM_NAME, replyTo: process.env.SMTP_REPLY_TO });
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

/** Email through the Vercel email service (signed HTTPS). Render never opens SMTP connections itself. */
export class RelayEmailAdapter implements Adapter {
  constructor(private url: string, private secret: string, private smtp: RelaySmtp) {}
  async send(target: string, subject: string | null, body: string, key?: string): Promise<SendResult> {
    const s = subject ?? 'Sipsara Knowledge Hub';
    const r = await relayPost(this.url, this.secret, 'send', { id: key ?? `adhoc-${Date.now()}-${Math.random().toString(36).slice(2)}`, to: target, subject: s, text: body, html: emailHtml(s, body), smtp: sealSmtp(this.secret, this.smtp) });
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
export function emailHtml(subject: string, body: string) {
  const linked = esc(body).replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" style="color:#512DA8">$1</a>');
  return `<!doctype html><html><body style="margin:0;background:#F5F0FF;font-family:'Noto Sans Sinhala',Inter,Arial,sans-serif;color:#211831">
<div style="max-width:560px;margin:24px auto;background:#fff;border-radius:16px;overflow:hidden">
<div style="background:#310D70;color:#FFC107;padding:16px 24px;font-weight:700">Sipsara Knowledge Hub · සිප්සර</div>
<div style="padding:24px"><h2 style="margin:0 0 12px;color:#512DA8;font-size:20px">${esc(subject)}</h2><p style="font-size:16px;line-height:1.6">${linked}</p></div>
<div style="padding:12px 24px;color:#655C73;font-size:13px;border-top:1px solid #eee">හීන විතරක් අරන් එන්න</div></div></body></html>`;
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
 */
export async function loadAdapters(db: PrismaClient): Promise<Record<'EMAIL' | 'SMS' | 'PUSH', Adapter>> {
  const base = buildAdapters();
  try {
    const rows = await db.integrationConfig.findMany({ where: { kind: { in: ['SMS', 'SMTP', 'EMAIL_RELAY'] }, isEnabled: true, secretsEnc: { not: null } } });
    const relay = rows.find((r) => r.kind === 'EMAIL_RELAY');
    const relayCfg = relay ? { url: String((relay.publicConfig as Record<string, string> | null)?.url ?? ''), secret: (JSON.parse(decrypt(relay.secretsEnc!)) as Record<string, string>).secret } : null;
    for (const r of rows) {
      const sec = JSON.parse(decrypt(r.secretsEnc!)) as Record<string, string>; const pub = (r.publicConfig ?? {}) as Record<string, string>;
      // Test (sandbox) mode means nothing is sent to real phones: messages are only logged.
      if (r.kind === 'SMS' && r.isSandbox) { base.SMS = new DevAdapter('SMS'); continue; }
      if (r.kind === 'SMS' && r.provider === 'notifylk' && pub.userId && sec.apiKey && pub.senderId) base.SMS = new NotifyLkAdapter(pub.userId, sec.apiKey, pub.senderId);
      if (r.kind === 'SMTP' && pub.host && pub.from) {
        const cfg = { host: pub.host, port: Number(pub.port ?? 587), secure: smtpSecure(pub.secure, Number(pub.port ?? 587)), user: pub.user, pass: sec.pass, from: pub.from, fromName: pub.fromName, replyTo: pub.replyTo };
        base.EMAIL = relayCfg?.url && relayCfg.secret ? new RelayEmailAdapter(relayCfg.url, relayCfg.secret, cfg) : new SmtpAdapter(cfg);
      }
    }
  } catch (e) { console.error('integration settings could not be loaded; using environment adapters:', (e as Error).message); }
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
