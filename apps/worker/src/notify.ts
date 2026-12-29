import { Prisma, PrismaClient } from '@skh/database';
import { t, formatLocalTime, Locale } from '@skh/i18n';

type Tx = Prisma.TransactionClient;
export type Channel = 'IN_APP' | 'EMAIL' | 'SMS' | 'PUSH';

export const CATEGORY: Record<string, { category: string; urgent: boolean }> = {
  VISIT_ARRIVAL: { category: 'ATTENDANCE', urgent: true },
  VISIT_DEPARTURE: { category: 'ATTENDANCE', urgent: true },
  VISIT_EXTENDED: { category: 'ATTENDANCE', urgent: true },
  ATTENDANCE_CHECK_IN: { category: 'ATTENDANCE', urgent: true },
  ATTENDANCE_CHECK_OUT: { category: 'ATTENDANCE', urgent: true },
  ATTENDANCE_ABSENT: { category: 'ATTENDANCE', urgent: true },
  STUDENT_ATTENDANCE_CHECK_IN: { category: 'ATTENDANCE', urgent: true },
  STUDENT_ATTENDANCE_CHECK_OUT: { category: 'ATTENDANCE', urgent: true },
  STUDENT_ATTENDANCE_ABSENT: { category: 'ATTENDANCE', urgent: true },
  ENROLLMENT_CONFIRMED: { category: 'ACADEMIC', urgent: false },
  CLASS_REMINDER: { category: 'SCHEDULE', urgent: false },
  CLASS_CANCELLED: { category: 'SCHEDULE', urgent: true },
  CLASS_RESCHEDULED: { category: 'SCHEDULE', urgent: true },
  CLASS_ADDED: { category: 'SCHEDULE', urgent: false },
  CLASS_PAUSED: { category: 'SCHEDULE', urgent: true },
  CLASS_RESUMED: { category: 'SCHEDULE', urgent: false },
  REGISTRATION_APPROVED: { category: 'ACCOUNT', urgent: true },
  INVITE_STUDENT: { category: 'ACCOUNT', urgent: true },
  INVITE_FAMILY: { category: 'ACCOUNT', urgent: true },
  INVITE_PARENT: { category: 'ACCOUNT', urgent: true },
  INVITE_STAFF: { category: 'ACCOUNT', urgent: true },
  PASSWORD_RESET: { category: 'ACCOUNT', urgent: true },
  PASSWORD_CHANGED: { category: 'ACCOUNT', urgent: true },
  CONTACT_ACK: { category: 'ACCOUNT', urgent: true },
  CONTACT_MESSAGE: { category: 'ACCOUNT', urgent: true },
  RECORDING_READY: { category: 'SCHEDULE', urgent: false },
  SUBSCRIPTION_EXPIRING: { category: 'FINANCE', urgent: false },
  SUBSCRIPTION_ACTIVE: { category: 'FINANCE', urgent: false },
  FEE_REMINDER: { category: 'FINANCE', urgent: false },
  INVOICE_ISSUED: { category: 'FINANCE', urgent: false },
  EXAM_SCHEDULED: { category: 'ACADEMIC', urgent: false },
  REGISTRATION_DECLINED: { category: 'ACCOUNT', urgent: true },
  REGISTRATION_RECEIVED: { category: 'ACCOUNT', urgent: true },
  CONTACT_VERIFY: { category: 'ACCOUNT', urgent: true },
  CERTIFICATE_ISSUED: { category: 'ACADEMIC', urgent: false },
  PAYMENT_RECEIVED: { category: 'FINANCE', urgent: false },
  RESULTS_PUBLISHED: { category: 'ACADEMIC', urgent: false },
  ASSIGNMENT_NEW: { category: 'ACADEMIC', urgent: false },
  ASSIGNMENT_MARKED: { category: 'ACADEMIC', urgent: false },
  ANNOUNCEMENT: { category: 'GENERAL', urgent: false },
  ANNOUNCEMENT_URGENT: { category: 'ACCOUNT', urgent: true },
};
/** Account/security messages cannot be switched off by preferences. */
const MANDATORY = new Set(['ACCOUNT']);

/** Render using an active DB template override if present, else the bundled i18n message. */
export async function render(db: Tx | PrismaClient, event: string, channel: Channel, locale: Locale, vars: Record<string, string>) {
  const tpl = await db.notificationTemplate.findUnique({ where: { event_channel_locale: { event, channel, locale } } });
  const fill = (s: string) => s.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => vars[k] ?? '');
  if (tpl?.isActive) return { subject: tpl.subject ? fill(tpl.subject) : null, body: fill(tpl.body) };
  return { subject: t(locale, `notificationTitles.${event}`), body: t(locale, `notifications.${event}`, vars) };
}

/** Next 07:00 Asia/Colombo if `now` falls in quiet hours (21:00–07:00), else now. */
export function afterQuietHours(now: Date, start = 21, end = 7): Date {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', hour: '2-digit', hour12: false }).format(now)) % 24;
  const quiet = start === end ? false : start > end ? h >= start || h < end : h >= start && h < end;
  if (!quiet) return now;
  const d = new Date(now);
  // Colombo is UTC+05:30 with no DST: end:00 local = (end - 5.5) UTC.
  const utcMin = ((end * 60 - 330) % 1440 + 1440) % 1440;
  d.setUTCHours(Math.floor(utcMin / 60), utcMin % 60, 0, 0);
  if (d <= now) d.setUTCDate(d.getUTCDate() + 1);
  return d;
}

/** Quiet hours from institute settings (default 21:00–07:00 Colombo). */
async function quietHours(tx: Tx): Promise<{ start: number; end: number }> {
  const row = await tx.systemSetting.findUnique({ where: { key: 'settings.notifications' } });
  const v = (row?.value ?? {}) as { quietStartHour?: number; quietEndHour?: number };
  const ok = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 23;
  return { start: ok(v.quietStartHour) ? v.quietStartHour! : 21, end: ok(v.quietEndHour) ? v.quietEndHour! : 7 };
}

export interface NotifyInput {
  userId: string;
  event: string;
  vars: Record<string, string>;
  dedupeKey: string;
  channels: { channel: Exclude<Channel, 'IN_APP'>; target: string | null | undefined }[];
  inApp?: boolean;
  /** Set false to not add the account's own email automatically (default: add it when the user has one). */
  email?: boolean;
  data?: Record<string, unknown>;
  /** The message is useless from this time on. If quiet hours would hold it that long, only the in-app entry is kept. */
  notAfter?: Date;
}

const EMAIL_RE = /^[^\s@<>,;"']+@[^\s@<>,;"']+\.[A-Za-z]{2,}$/;
export const validEmail = (e: string | null | undefined): e is string => !!e && e.length <= 254 && EMAIL_RE.test(e);

/**
 * Email to an address that has no account (an applicant, a contact-form sender, the institute inbox).
 * Durable and idempotent like notify(): the delivery row is retried by the worker; never shown in any inbox.
 */
export async function notifyAddress(tx: Tx, n: { event: string; dedupeKey: string; locale: Locale; vars: Record<string, string>; email: string | null | undefined; data?: Record<string, unknown> }) {
  if (!validEmail(n.email)) return null;
  const exists = await tx.notification.findUnique({ where: { dedupeKey: n.dedupeKey } });
  if (exists) return exists;
  const meta = CATEGORY[n.event] ?? { category: 'GENERAL', urgent: false };
  const r = await render(tx, n.event, 'EMAIL', n.locale, n.vars);
  const notification = await tx.notification.create({
    data: { userId: null, event: n.event, category: meta.category, title: r.subject ?? n.event, body: r.body, data: (n.data ?? {}) as Prisma.InputJsonValue, dedupeKey: n.dedupeKey, readAt: new Date() },
  });
  await tx.notificationDelivery.create({ data: { notificationId: notification.id, channel: 'EMAIL', target: n.email!.toLowerCase(), subject: r.subject, body: r.body, status: 'QUEUED', nextAttemptAt: new Date() } });
  return notification;
}

/** Creates one Notification (deduplicated) and its per-channel deliveries in the recipient's language. */
export async function notify(tx: Tx, n: NotifyInput) {
  const exists = await tx.notification.findUnique({ where: { dedupeKey: n.dedupeKey } });
  if (exists) return exists; // idempotent re-processing
  const user = await tx.user.findUnique({ where: { id: n.userId }, select: { locale: true, status: true, email: true } });
  if (!user || user.status === 'DISABLED') return null;
  const locale = user.locale as Locale;
  const meta = CATEGORY[n.event] ?? { category: 'GENERAL', urgent: false };
  const prefs = await tx.notificationPreference.findMany({ where: { userId: n.userId, category: meta.category } });
  const allowed = (c: Channel) => MANDATORY.has(meta.category) || prefs.find((p) => p.channel === c)?.enabled !== false;
  const inApp = await render(tx, n.event, 'IN_APP', locale, n.vars);
  const qh = await quietHours(tx);
  const when = meta.urgent ? new Date() : afterQuietHours(new Date(), qh.start, qh.end);
  const tooLate = !!n.notAfter && when >= n.notAfter;

  const notification = await tx.notification.create({
    data: {
      userId: n.userId, event: n.event, category: meta.category, title: inApp.subject ?? n.event, body: inApp.body,
      data: (n.data ?? {}) as Prisma.InputJsonValue, dedupeKey: n.dedupeKey,
      // In-app inbox is pre-read for invite-only users who cannot log in yet.
      readAt: n.inApp === false ? new Date() : null,
    },
  });
  if (n.inApp !== false) {
    await tx.notificationDelivery.create({ data: { notificationId: notification.id, channel: 'IN_APP', target: n.userId, status: 'DELIVERED', provider: 'in-app', body: inApp.body, deliveredAt: new Date() } });
  }
  const channels = [...n.channels];
  // Every message also goes to the account's own email unless the caller already addressed email or opted out.
  if (n.email !== false && user.email && !channels.some((c) => c.channel === 'EMAIL')) channels.push({ channel: 'EMAIL', target: user.email });
  for (const c of channels) {
    const r = await render(tx, n.event, c.channel, locale, n.vars);
    const skip = !c.target ? 'NO_TARGET' : !allowed(c.channel) ? 'PREFERENCE_OFF' : tooLate ? 'QUIET_HOURS' : null;
    await tx.notificationDelivery.create({
      data: {
        notificationId: notification.id, channel: c.channel, target: c.target ?? '-', subject: r.subject, body: r.body,
        status: skip ? 'SKIPPED' : 'QUEUED', lastError: skip, nextAttemptAt: when,
      },
    });
  }
  return notification;
}

export const timeFor = (iso: string, locale: Locale) => formatLocalTime(new Date(iso), locale);
export const dateFor = (d: Date, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', day: 'numeric', month: 'short' }).format(d);
