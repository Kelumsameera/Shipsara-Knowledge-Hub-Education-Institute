import { createHash } from 'crypto';
import { Prisma } from '@skh/database';
import type { Locale } from '@skh/i18n';
import { t } from '@skh/i18n';
import { publicSiteUrl } from '@skh/config/dist/siteUrl';
import { notify, notifyAddress, timeFor, dateFor, validEmail } from './notify';

type Tx = Prisma.TransactionClient;
type Payload = Record<string, any>;
// Links in messages must never point at localhost from a deployed host.
const web = () => publicSiteUrl();

async function pushTargets(tx: Tx, userId: string) {
  const devices = await tx.device.findMany({ where: { userId, pushToken: { not: null } }, select: { pushToken: true } });
  return devices.map((d) => ({ channel: 'PUSH' as const, target: d.pushToken }));
}

/** Verified guardians with a portal account, optionally only those who receive attendance alerts. */
async function guardiansOf(tx: Tx, studentId: string, attendanceOnly = false) {
  return tx.studentGuardian.findMany({
    where: { studentId, verifiedAt: { not: null }, guardian: { userId: { not: null } }, ...(attendanceOnly ? { receiveAttendance: true } : {}) },
    include: { guardian: { include: { user: { select: { id: true, locale: true, email: true } } } } },
  });
}

/**
 * Remembers which phones one message has been queued for, so guardians who share a phone get one SMS, not one each.
 * A phone counts as used only once an SMS is really queued: if the first guardian switched SMS off, the next still gets it.
 */
function smsOnce(tx: Tx) {
  const used = new Set<string>();
  return {
    channel: (phone: string | null | undefined) => (phone && used.has(phone) ? [] : [{ channel: 'SMS' as const, target: phone }]),
    async sent(row: { id: string } | null, phone: string | null | undefined) {
      if (row && phone && !used.has(phone) && await tx.notificationDelivery.count({ where: { notificationId: row.id, channel: 'SMS', status: { not: 'SKIPPED' } } })) used.add(phone);
    },
  };
}

async function className(tx: Tx, sessionOrClass: { sessionId?: string; classId?: string }) {
  if (sessionOrClass.sessionId) {
    const s = await tx.classSession.findUniqueOrThrow({ where: { id: sessionOrClass.sessionId }, include: { class: true } });
    return { en: s.class.nameEn, si: s.class.nameSi ?? s.class.nameEn, session: s };
  }
  const c = await tx.class.findUniqueOrThrow({ where: { id: sessionOrClass.classId! } });
  return { en: c.nameEn, si: c.nameSi ?? c.nameEn, session: null };
}

/**
 * Everyone told about a timetable change for a class: verified parents (SMS + push) and the
 * enrolled students' own accounts (in-app + push only, no extra SMS cost). One entry per account.
 */
async function classFamilies(tx: Tx, classId: string) {
  const enrolled = await tx.enrollment.findMany({ where: { classId, status: 'ACTIVE' }, select: { studentId: true, student: { select: { user: { select: { id: true, locale: true } } } } } });
  const out = new Map<string, { userId: string; locale: Locale; sms: string | null }>();
  for (const e of enrolled) {
    for (const g of await guardiansOf(tx, e.studentId)) out.set(g.guardian.user!.id, { userId: g.guardian.user!.id, locale: g.guardian.user!.locale as Locale, sms: g.guardian.phone });
    const u = e.student.user;
    if (u && !out.has(u.id)) out.set(u.id, { userId: u.id, locale: u.locale as Locale, sms: null });
  }
  return [...out.values()];
}
async function tellFamilies(tx: Tx, classId: string, event: string, key: string, vars: (l: Locale) => Record<string, string>) {
  const once = smsOnce(tx);
  for (const r of await classFamilies(tx, classId)) {
    const row = await notify(tx, {
      userId: r.userId, event, dedupeKey: `${key}:${r.userId}`, vars: vars(r.locale),
      channels: [...(r.sms ? once.channel(r.sms) : []), ...(await pushTargets(tx, r.userId))],
    });
    await once.sent(row, r.sms);
  }
}
type Audience = { id: string; audience: string; classId: string | null; branchId: string | null };
/** Active accounts an announcement is for, optionally only those among `userIds`. The phone falls back to the student/guardian record. */
async function announcementRecipients(tx: Tx, ann: Audience, userIds?: string[]) {
  const branch = ann.branchId ? { branchId: ann.branchId } : {};
  const among = userIds ? { userId: { in: userIds } } : {};
  const users = new Map<string, { id: string; locale: string; phone: string | null }>();
  const add = (u: { id: string; locale: string; phone: string | null; status: string } | null | undefined, phone?: string | null) => { if (u && u.status === 'ACTIVE') users.set(u.id, { ...u, phone: u.phone ?? phone ?? null }); };
  const sel = { id: true, locale: true, phone: true, status: true } as const;
  const studentWhere = ann.audience === 'CLASS' ? { enrollments: { some: { classId: ann.classId!, status: 'ACTIVE' as const } } } : { status: 'ACTIVE' as const, ...branch };
  if (['STUDENTS', 'CLASS'].includes(ann.audience)) for (const s of await tx.student.findMany({ where: { ...studentWhere, ...among }, select: { phone: true, user: { select: sel } } })) add(s.user, s.phone);
  if (['PARENTS', 'CLASS'].includes(ann.audience)) for (const g of await tx.studentGuardian.findMany({ where: { verifiedAt: { not: null }, student: studentWhere, ...(userIds ? { guardian: among } : {}) }, select: { guardian: { select: { phone: true, user: { select: sel } } } } })) add(g.guardian.user, g.guardian.phone);
  if (ann.audience === 'TEACHERS') for (const t of await tx.teacher.findMany({ where: among, select: { user: { select: sel } } })) add(t.user);
  if (ann.audience === 'STAFF') for (const u of await tx.user.findMany({ where: { ...(userIds ? { id: { in: userIds } } : {}), status: 'ACTIVE', roles: { some: { role: { key: { notIn: ['STUDENT', 'PARENT', 'TEACHER'] } }, ...(ann.branchId ? { OR: [{ branchId: ann.branchId }, { branchId: null }] } : {}) } } }, select: sel })) add(u);
  return [...users.values()];
}
const ANNOUNCEMENT_CHUNK = 50;

const studentName = (s: { preferredName: string | null; fullNameEn: string; fullNameSi: string | null }, l: Locale) =>
  s.preferredName ?? (l === 'si' ? s.fullNameSi ?? s.fullNameEn : s.fullNameEn);

async function visitNotice(tx: Tx, p: Payload, event: 'VISIT_ARRIVAL' | 'VISIT_DEPARTURE' | 'VISIT_EXTENDED') {
  const visit = await tx.visit.findUniqueOrThrow({ where: { id: p.visitId }, include: { student: true } });
  if (visit.status === 'CANCELLED' || (event === 'VISIT_EXTENDED' && visit.status !== 'ACTIVE')) return;
  const once = smsOnce(tx);
  for (const link of await guardiansOf(tx, visit.studentId, true)) {
    const user = link.guardian.user!;
    const locale = user.locale as Locale;
    const phone = link.guardian.phone;
    const row = await notify(tx, {
      userId: user.id, event, dedupeKey: p.eventId + ':' + user.id, email: false,
      vars: { studentName: studentName(visit.student, locale), time: timeFor(p.at, locale),
        purpose: locale === 'si' ? p.purposeSi : p.purposeEn },
      channels: phone ? once.channel(phone) : [],
      data: { visitId: visit.id, studentId: visit.studentId },
    });
    await once.sent(row, phone);
  }
}

async function attendance(tx: Tx, p: Payload, event: 'ATTENDANCE_CHECK_IN' | 'ATTENDANCE_CHECK_OUT') {
  const student = await tx.student.findUniqueOrThrow({ where: { id: p.studentId } });
  const cls = await className(tx, { sessionId: p.sessionId });
  if (student.userId) {
    const u = await tx.user.findUniqueOrThrow({ where: { id: student.userId }, select: { locale: true } });
    const l = u.locale as Locale;
    await notify(tx, {
      userId: student.userId, event: `STUDENT_${event}`, dedupeKey: `student:${p.eventId}:${student.userId}`,
      vars: { className: l === 'si' ? cls.si : cls.en, time: timeFor(p.at, l) },
      channels: await pushTargets(tx, student.userId), email: false,
      data: { sessionId: p.sessionId, delayed: !!p.delayed },
    });
  }
  const once = smsOnce(tx);
  for (const g of await guardiansOf(tx, p.studentId, true)) {
    const u = g.guardian.user!;
    const l = u.locale as Locale;
    const delayedNote = p.delayed ? ` ${t(l, 'notifications.ATTENDANCE_DELAYED_NOTE')}` : '';
    const row = await notify(tx, {
      userId: u.id, event, dedupeKey: `${p.eventId}:${u.id}`,
      vars: { studentName: studentName(student, l), className: l === 'si' ? cls.si : cls.en, time: timeFor(p.at, l) + '' },
      channels: [...once.channel(g.guardian.phone), ...(await pushTargets(tx, u.id))],
      data: { studentId: p.studentId, sessionId: p.sessionId, delayed: !!p.delayed },
    });
    await once.sent(row, g.guardian.phone);
    if (delayedNote) {
      // Append the "sent late" note so parents are never misled about timing.
      const n = await tx.notification.findUniqueOrThrow({ where: { dedupeKey: `${p.eventId}:${u.id}` } });
      if (!n.body.endsWith(delayedNote.trim())) {
        await tx.notification.update({ where: { id: n.id }, data: { body: n.body + delayedNote } });
        const ds = await tx.notificationDelivery.findMany({ where: { notificationId: n.id } });
        for (const d of ds) await tx.notificationDelivery.update({ where: { id: d.id }, data: { body: d.body + delayedNote } });
      }
    }
  }
}

const money = (minor: unknown) => `Rs. ${(Number(minor) / 100).toLocaleString('en-LK', { minimumFractionDigits: 2 })}`;
const ymd = (d: Date | null | undefined, l: Locale) => (d ? new Intl.DateTimeFormat(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium' }).format(d) : '—');
const stamp = (p: Payload, fallback: string) => (typeof p.eventId === 'string' ? p.eventId : fallback);

/** The student's own account plus verified guardians with accounts. */
async function familyOf(tx: Tx, studentId: string) {
  const out: { id: string; locale: Locale }[] = (await guardiansOf(tx, studentId)).map((g) => ({ id: g.guardian.user!.id, locale: g.guardian.user!.locale as Locale }));
  const s = await tx.student.findUnique({ where: { id: studentId }, select: { userId: true } });
  if (s?.userId) { const u = await tx.user.findUnique({ where: { id: s.userId }, select: { id: true, locale: true } }); if (u) out.push({ id: u.id, locale: u.locale as Locale }); }
  return out;
}

/** Applicant addresses (student + guardians given on the form), unique, valid only. */
async function applicantEmails(tx: Tx, studentId: string) {
  const s = await tx.student.findUnique({ where: { id: studentId }, include: { guardians: { include: { guardian: true } } } });
  if (!s) return { s: null, emails: [] as string[] };
  const emails = [...new Set([s.email, ...s.guardians.map((g) => g.guardian.email)].filter(validEmail).map((e) => e.toLowerCase()))];
  return { s, emails };
}

export const handlers: Record<string, (tx: Tx, p: Payload) => Promise<void>> = {
  'visit.arrival': (tx, p) => visitNotice(tx, p, 'VISIT_ARRIVAL'),
  'visit.departure': (tx, p) => visitNotice(tx, p, 'VISIT_DEPARTURE'),
  'visit.extended': (tx, p) => visitNotice(tx, p, 'VISIT_EXTENDED'),
  'attendance.check_in': (tx, p) => attendance(tx, p, 'ATTENDANCE_CHECK_IN'),
  'attendance.check_out': (tx, p) => attendance(tx, p, 'ATTENDANCE_CHECK_OUT'),

  'attendance.absent': async (tx, p) => {
    const student = await tx.student.findUniqueOrThrow({ where: { id: p.studentId } });
    const cls = await className(tx, { sessionId: p.sessionId });
    if (student.userId) {
      const u = await tx.user.findUniqueOrThrow({ where: { id: student.userId }, select: { locale: true } });
      const l = u.locale as Locale;
      await notify(tx, {
        userId: student.userId, event: 'STUDENT_ATTENDANCE_ABSENT',
        dedupeKey: `student:absent:${p.sessionId}:${student.id}:${student.userId}`,
        vars: { className: l === 'si' ? cls.si : cls.en, date: dateFor(cls.session!.startsAt, l) },
        channels: await pushTargets(tx, student.userId), email: false, data: { sessionId: p.sessionId },
      });
    }
    const once = smsOnce(tx);
    for (const g of await guardiansOf(tx, p.studentId, true)) {
      const u = g.guardian.user!, l = u.locale as Locale;
      const row = await notify(tx, {
        userId: u.id, event: 'ATTENDANCE_ABSENT', dedupeKey: `absent:${p.sessionId}:${p.studentId}:${u.id}`,
        vars: { studentName: studentName(student, l), className: l === 'si' ? cls.si : cls.en, date: dateFor(cls.session!.startsAt, l) },
        channels: [...once.channel(g.guardian.phone), ...(await pushTargets(tx, u.id))],
      });
      await once.sent(row, g.guardian.phone);
    }
  },

  'enrollment.confirmed': async (tx, p) => {
    const student = await tx.student.findUniqueOrThrow({ where: { id: p.studentId } });
    const cls = await className(tx, { classId: p.classId });
    const recipients = (await guardiansOf(tx, p.studentId)).map((g) => ({ id: g.guardian.user!.id, locale: g.guardian.user!.locale as Locale }));
    if (student.userId) {
      const su = await tx.user.findUnique({ where: { id: student.userId } });
      if (su) recipients.push({ id: su.id, locale: su.locale as Locale });
    }
    for (const r of recipients) {
      await notify(tx, {
        userId: r.id, event: 'ENROLLMENT_CONFIRMED', dedupeKey: `enrol:${p.studentId}:${p.classId}:${r.id}:${p.enrollmentId ?? ''}`,
        vars: { studentName: studentName(student, r.locale), className: r.locale === 'si' ? cls.si : cls.en },
        channels: await pushTargets(tx, r.id),
      });
    }
  },

  'payment.completed': async (tx, p) => {
    const student = await tx.student.findUniqueOrThrow({ where: { id: p.studentId } });
    const amount = `Rs. ${(Number(p.amount) / 100).toLocaleString('en-LK', { minimumFractionDigits: 2 })}`;
    for (const g of await guardiansOf(tx, p.studentId)) {
      const u = g.guardian.user!;
      await notify(tx, {
        userId: u.id, event: 'PAYMENT_RECEIVED', dedupeKey: p.eventId ? `${p.eventId}:${u.id}` : `payment:${p.paymentId}:${u.id}`,
        vars: { studentName: studentName(student, u.locale as Locale), amount, receiptNo: String(p.receiptNo) },
        channels: await pushTargets(tx, u.id),
      });
    }
  },

  'results.published': async (tx, p) => {
    const student = await tx.student.findUniqueOrThrow({ where: { id: p.studentId } });
    const recipients = (await guardiansOf(tx, p.studentId)).filter((g) => g.canViewResults && !g.restricted).map((g) => ({ id: g.guardian.user!.id, locale: g.guardian.user!.locale as Locale }));
    if (student.userId) { const su = await tx.user.findUnique({ where: { id: student.userId } }); if (su) recipients.push({ id: su.id, locale: su.locale as Locale }); }
    for (const r of recipients) {
      await notify(tx, { userId: r.id, event: 'RESULTS_PUBLISHED', dedupeKey: `results:${p.examinationId}:${p.studentId}:${r.id}`, vars: { examName: r.locale === 'si' ? String(p.examNameSi) : String(p.examName), studentName: studentName(student, r.locale) }, channels: await pushTargets(tx, r.id) });
    }
  },

  /** Tell assigned students (in-app/push) about a new assignment. */
  'assignment.created': async (tx, p) => {
    const a = await tx.assignment.findUnique({ where: { id: String(p.assignmentId) }, include: { class: true } });
    if (!a) return;
    const studs = await tx.enrollment.findMany({ where: { classId: a.classId, status: 'ACTIVE', ...(a.studentIds.length ? { studentId: { in: a.studentIds } } : {}) }, include: { student: true } });
    for (const e of studs) {
      if (!e.student.userId) continue;
      const u = await tx.user.findUnique({ where: { id: e.student.userId } }); if (!u) continue;
      const si = u.locale === 'si';
      const due = a.dueAt.toLocaleString(si ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });
      await notify(tx, { userId: u.id, event: 'ASSIGNMENT_NEW', dedupeKey: `assignment.new:${a.id}:${u.id}`, vars: { title: si ? a.titleSi ?? a.titleEn : a.titleEn, className: si ? a.class.nameSi ?? a.class.nameEn : a.class.nameEn, dueAt: due }, channels: await pushTargets(tx, u.id) });
    }
  },

  /**
   * Splits an announcement's audience into small jobs. One job for everybody would exceed the transaction time
   * limit for a large audience, roll back and start again from zero until it is given up.
   */
  'announcement.published': async (tx, p) => {
    const ann = await tx.announcement.findUnique({ where: { id: String(p.announcementId) } });
    if (!ann) return;
    const recipients = await announcementRecipients(tx, ann);
    const ids = recipients.map((u) => u.id);
    // Decided here, over the whole audience: accounts sharing a phone can land in different jobs. Urgent messages ignore
    // preferences, so the first account always keeps the SMS.
    const phones = new Set<string>(), shared = new Set<string>();
    for (const u of recipients) if (u.phone) { if (phones.has(u.phone)) shared.add(u.id); else phones.add(u.phone); }
    const jobs: Prisma.OutboxEventCreateManyInput[] = [];
    for (let i = 0; i < ids.length; i += ANNOUNCEMENT_CHUNK) jobs.push({ type: 'announcement.deliver', payload: { announcementId: ann.id, userIds: ids.slice(i, i + ANNOUNCEMENT_CHUNK), noSmsIds: ids.slice(i, i + ANNOUNCEMENT_CHUNK).filter((id) => shared.has(id)) }, dedupeKey: `announcement:${ann.id}:${i / ANNOUNCEMENT_CHUNK}` });
    if (jobs.length) await tx.outboxEvent.createMany({ data: jobs, skipDuplicates: true });
  },

  /** One part of an announcement's audience: in-app + push, plus SMS when marked as an emergency. */
  'announcement.deliver': async (tx, p) => {
    const ann = await tx.announcement.findUnique({ where: { id: String(p.announcementId) } });
    if (!ann) return; // deleted before this part was sent
    const noSms = new Set((p.noSmsIds ?? []) as string[]);
    for (const u of await announcementRecipients(tx, ann, p.userIds as string[])) {
      const si = u.locale === 'si';
      await notify(tx, {
        userId: u.id, event: ann.isEmergency ? 'ANNOUNCEMENT_URGENT' : 'ANNOUNCEMENT', dedupeKey: `announcement:${ann.id}:${u.id}`, data: { announcementId: ann.id },
        vars: { title: si ? ann.titleSi ?? ann.titleEn : ann.titleEn, body: (si ? ann.bodySi ?? ann.bodyEn : ann.bodyEn).slice(0, 300) },
        channels: [...await pushTargets(tx, u.id), ...(ann.isEmergency && !noSms.has(u.id) ? [{ channel: 'SMS' as const, target: u.phone }] : [])],
      });
    }
  },

  /** Marks published: notify the student and guardians allowed to see results. */
  'assignment.marked': async (tx, p) => {
    const student = await tx.student.findUniqueOrThrow({ where: { id: String(p.studentId) } });
    const recipients = (await guardiansOf(tx, String(p.studentId))).filter((g) => g.canViewResults && !g.restricted).map((g) => ({ id: g.guardian.user!.id, locale: g.guardian.user!.locale as Locale }));
    if (student.userId) { const su = await tx.user.findUnique({ where: { id: student.userId } }); if (su) recipients.push({ id: su.id, locale: su.locale as Locale }); }
    const revised = Number(p.version) > 1 ? `:${Number(p.version)}` : '';
    for (const r of recipients) await notify(tx, { userId: r.id, event: 'ASSIGNMENT_MARKED', dedupeKey: `assignment.marked:${p.assignmentId}:${p.studentId}:${r.id}${revised}`, vars: { title: r.locale === 'si' ? String(p.titleSi) : String(p.title) }, channels: await pushTargets(tx, r.id) });
  },

  /** Invitation delivery for newly approved students and their guardians. */
  'student.approved': async (tx, p) => {
    const student = await tx.student.findUniqueOrThrow({ where: { id: p.studentId }, include: { guardians: { include: { guardian: true } } } });
    const invites = (p.invites ?? []) as { userId: string; token: string }[];
    const linkOf = (token: string) => `${web()}/invite?token=${encodeURIComponent(token)}`;
    // Most students have no phone of their own. When their invitation would go to a guardian who is invited here too,
    // that guardian gets one SMS with both links instead of two messages a second apart.
    const studentInvite = invites.find((i) => i.userId === student.userId);
    const studentPhone = student.phone ?? student.guardians.find((g) => g.isPrimary)?.guardian.phone;
    const familyUserId = studentInvite && studentPhone
      ? student.guardians.find((g) => g.guardian.phone === studentPhone && invites.some((i) => i.userId === g.guardian.userId))?.guardian.userId : null;
    for (const inv of invites) {
      const user = await tx.user.findUniqueOrThrow({ where: { id: inv.userId } });
      const l = user.locale as Locale;
      const isStudent = user.id === student.userId;
      const guardian = student.guardians.find((g) => g.guardian.userId === user.id)?.guardian;
      const phone = isStudent ? studentPhone : guardian?.phone ?? user.phone;
      const both = !isStudent && user.id === familyUserId;
      const email = isStudent ? student.email : guardian?.email ?? user.email;
      await notify(tx, {
        userId: user.id, event: isStudent ? 'INVITE_STUDENT' : both ? 'INVITE_FAMILY' : 'INVITE_PARENT', dedupeKey: `invite:${p.studentId}:${user.id}`, inApp: false,
        vars: { studentName: studentName(student, l), studentNo: p.studentNo, link: linkOf(inv.token), ...(both ? { studentLink: linkOf(studentInvite!.token) } : {}) },
        channels: [...(isStudent && familyUserId ? [] : [{ channel: 'SMS' as const, target: phone }]), { channel: 'EMAIL', target: email }],
      });
    }
  },

  'auth.password_reset_requested': async (tx, p) => {
    const user = await tx.user.findUniqueOrThrow({ where: { id: p.userId } });
    await notify(tx, {
      userId: user.id, event: 'PASSWORD_RESET', dedupeKey: `reset:${createHash('sha256').update(String(p.token)).digest('hex')}`, inApp: false,
      vars: { link: `${web()}/reset-password?token=${encodeURIComponent(p.token)}` },
      channels: [{ channel: 'EMAIL', target: user.email }, { channel: 'SMS', target: user.email ? null : user.phone }],
    });
  },

  /** A user asked to change their email/phone: the code goes only to the NEW address, proving they control it. */
  'auth.contact_verify': async (tx, p) => {
    await notify(tx, {
      userId: p.userId, event: 'CONTACT_VERIFY', dedupeKey: `contact:${createHash('sha256').update(String(p.tokenId)).digest('hex')}`, inApp: false,
      vars: { code: String(p.code) },
      channels: [{ channel: p.kind === 'email' ? 'EMAIL' : 'SMS', target: p.value }],
    });
  },

  /** In-app + push to the student and verified guardians; the verify link is public by design. */
  'certificate.issued': async (tx, p) => {
    const c = await tx.certificate.findUnique({ where: { id: p.certificateId }, include: { student: true } });
    if (!c || c.revokedAt) return;
    const ids = [c.student.userId, ...(await guardiansOf(tx, c.studentId)).map((g) => g.guardian.userId)].filter(Boolean) as string[];
    for (const id of new Set(ids)) {
      const u = await tx.user.findUniqueOrThrow({ where: { id } }), l = u.locale as Locale;
      await notify(tx, {
        userId: id, event: 'CERTIFICATE_ISSUED', dedupeKey: `cert:${c.id}:${id}`,
        vars: { studentName: studentName(c.student, l), title: l === 'si' ? c.titleSi ?? c.titleEn : c.titleEn, number: c.number, link: `${web()}/verify/${c.verifyCode}` },
        channels: await pushTargets(tx, id), data: { certificateId: c.id },
      });
    }
  },

  'class.reminder': async (tx, p) => {
    const cls = await className(tx, { sessionId: p.sessionId });
    const startsAt = cls.session!.startsAt;
    // Cancelled, moved or already begun while this event waited (e.g. the host was asleep): nothing to remind about.
    if (!['SCHEDULED', 'READY'].includes(cls.session!.status) || startsAt <= new Date()) return;
    const enrolled = await tx.enrollment.findMany({ where: { classId: cls.session!.classId, status: 'ACTIVE' }, include: { student: true } });
    for (const e of enrolled) {
      const ids = [e.student.userId, ...(await guardiansOf(tx, e.studentId)).map((g) => g.guardian.userId)].filter(Boolean) as string[];
      for (const id of new Set(ids)) {
        const u = await tx.user.findUniqueOrThrow({ where: { id } }), l = u.locale as Locale;
        await notify(tx, {
          userId: id, event: 'CLASS_REMINDER', dedupeKey: `reminder:${p.sessionId}:${id}`,
          vars: { className: l === 'si' ? cls.si : cls.en, time: timeFor(cls.session!.startsAt.toISOString(), l) },
          channels: await pushTargets(tx, id), // reminders: in-app + push only (no SMS cost)
          data: { sessionId: p.sessionId, startsAt: startsAt.toISOString() }, notAfter: startsAt,
        });
      }
    }
  },

  'class.cancelled': async (tx, p) => {
    const cls = await className(tx, { sessionId: p.sessionId });
    await tellFamilies(tx, cls.session!.classId, 'CLASS_CANCELLED', `cancel:${p.sessionId}`, (l) => ({ className: l === 'si' ? cls.si : cls.en, date: dateFor(cls.session!.startsAt, l) }));
  },

  /** A one-off session (extra, revision, makeup, exam…) was added to the timetable. */
  'class.added': async (tx, p) => {
    const cls = await className(tx, { sessionId: p.sessionId });
    const s = cls.session!;
    if (s.status === 'CANCELLED' || s.startsAt.getTime() < Date.now()) return;
    await tellFamilies(tx, s.classId, 'CLASS_ADDED', `added:${p.sessionId}`, (l) => ({ className: l === 'si' ? cls.si : cls.en, date: dateFor(s.startsAt, l), time: timeFor(s.startsAt.toISOString(), l) }));
  },

  'class.rescheduled': async (tx, p) => {
    const cls = await className(tx, { sessionId: p.sessionId });
    const target = await tx.classSession.findUniqueOrThrow({ where: { id: p.newSessionId } });
    await tellFamilies(tx, cls.session!.classId, 'CLASS_RESCHEDULED', `resched:${p.sessionId}`, (l) => ({ className: l === 'si' ? cls.si : cls.en, date: dateFor(cls.session!.startsAt, l), newDate: dateFor(target.startsAt, l), time: timeFor(target.startsAt.toISOString(), l) }));
  },

  /** A weekly time was paused and its announced future sessions removed. */
  'schedule.paused': async (tx, p) => {
    const sch = await tx.schedule.findUnique({ where: { id: p.scheduleId } });
    if (!sch?.pausedAt) return; // resumed again before delivery: nothing to announce
    const cls = await className(tx, { classId: sch.classId });
    await tellFamilies(tx, sch.classId, 'CLASS_PAUSED', `paused:${p.scheduleId}:${sch.pausedAt.getTime()}`, (l) => ({ className: l === 'si' ? cls.si : cls.en, reason: String(p.reason ?? '') }));
  },

  /** A paused weekly time is back; tells families the next session. */
  'schedule.resumed': async (tx, p) => {
    const sch = await tx.schedule.findUnique({ where: { id: p.scheduleId } });
    if (!sch || sch.pausedAt) return; // paused again before delivery
    const next = await tx.classSession.findFirst({ where: { scheduleId: sch.id, status: { in: ['SCHEDULED', 'READY'] }, startsAt: { gt: new Date() } }, orderBy: { startsAt: 'asc' } });
    if (!next) return;
    const cls = await className(tx, { classId: sch.classId });
    await tellFamilies(tx, sch.classId, 'CLASS_RESUMED', `resumed:${next.id}`, (l) => ({ className: l === 'si' ? cls.si : cls.en, date: dateFor(next.startsAt, l), time: timeFor(next.startsAt.toISOString(), l) }));
  },

  /** Staff re-sent an invitation (older links already revoked by the API). */
  'user.invited': async (tx, p) => {
    const user = await tx.user.findUniqueOrThrow({ where: { id: p.userId }, include: { student: true, guardian: { include: { students: { where: { verifiedAt: { not: null } }, include: { student: true }, take: 1 } } } } });
    const l = user.locale as Locale;
    const link = `${web()}/invite?token=${encodeURIComponent(p.token)}`;
    const dedupeKey = `reinvite:${createHash('sha256').update(String(p.token)).digest('hex')}`;
    if (user.student) {
      const guardianPhone = (await tx.studentGuardian.findFirst({ where: { studentId: user.student.id, isPrimary: true }, include: { guardian: true } }))?.guardian.phone;
      await notify(tx, { userId: user.id, event: 'INVITE_STUDENT', dedupeKey, inApp: false, vars: { studentNo: user.student.studentNo ?? '', link },
        channels: [{ channel: 'SMS', target: user.student.phone ?? guardianPhone }, { channel: 'EMAIL', target: user.student.email }] });
    } else if (!user.guardian) {
      // Teachers and office staff: no child to name, so they must not get the parent wording.
      await notify(tx, { userId: user.id, event: 'INVITE_STAFF', dedupeKey, inApp: false, vars: { name: user.displayName, link },
        channels: [{ channel: 'SMS', target: user.phone }, { channel: 'EMAIL', target: user.email }] });
    } else {
      const child = user.guardian.students[0]?.student;
      await notify(tx, { userId: user.id, event: 'INVITE_PARENT', dedupeKey, inApp: false,
        vars: { studentName: child ? studentName(child, l) : '', studentNo: child?.studentNo ?? '', link },
        channels: [{ channel: 'SMS', target: user.guardian?.phone ?? user.phone }, { channel: 'EMAIL', target: user.guardian?.email ?? user.email }] });
    }
  },

  /** Security notice after a password change or reset: email (or SMS when there is no email). */
  'auth.password_changed': async (tx, p) => {
    const user = await tx.user.findUnique({ where: { id: p.userId } });
    if (!user) return;
    await notify(tx, {
      userId: user.id, event: 'PASSWORD_CHANGED', dedupeKey: `pwchanged:${p.userId}:${p.nonce}`,
      vars: { link: `${web()}/forgot-password` },
      channels: [{ channel: 'EMAIL', target: user.email }, { channel: 'SMS', target: user.email ? null : user.phone }],
    });
  },

  /** Application received: email confirmation to the addresses on the form (no account exists yet). */
  'student.registered': async (tx, p) => {
    const { s, emails } = await applicantEmails(tx, p.studentId);
    if (!s) return;
    const id = stamp(p, `reg-${p.studentId}`);
    for (const email of emails) await notifyAddress(tx, { event: 'REGISTRATION_RECEIVED', dedupeKey: `${id}:${email}`, locale: 'si', email, vars: { studentName: s.fullNameEn } });
  },

  /** Application not accepted. The internal reason is never included. */
  'student.rejected': async (tx, p) => {
    const { s, emails } = await applicantEmails(tx, p.studentId);
    if (!s) return;
    const id = stamp(p, `rej-${p.studentId}`);
    for (const email of emails) await notifyAddress(tx, { event: 'REGISTRATION_DECLINED', dedupeKey: `${id}:${email}`, locale: 'si', email, vars: { studentName: s.fullNameEn } });
  },

  'exam.scheduled': async (tx, p) => {
    const e = await tx.examination.findUnique({ where: { id: p.examinationId } });
    if (!e?.classId) return;
    const enrolled = await tx.enrollment.findMany({ where: { classId: e.classId, status: 'ACTIVE' }, select: { studentId: true } });
    for (const { studentId } of enrolled) for (const r of await familyOf(tx, studentId)) {
      await notify(tx, { userId: r.id, event: 'EXAM_SCHEDULED', dedupeKey: `exam.scheduled:${e.id}:${r.id}`,
        vars: { examName: r.locale === 'si' ? e.titleSi ?? e.titleEn : e.titleEn, date: e.startsAt ? `${ymd(e.startsAt, r.locale)} ${timeFor(e.startsAt.toISOString(), r.locale)}` : '—' },
        channels: await pushTargets(tx, r.id) });
    }
  },

  'invoice.issued': async (tx, p) => {
    const inv = await tx.invoice.findUnique({ where: { id: p.invoiceId }, include: { student: true } });
    if (!inv || inv.total <= 0 || inv.status === 'PAID' || inv.status === 'VOID') return;
    for (const r of await familyOf(tx, inv.studentId)) await notify(tx, { userId: r.id, event: 'INVOICE_ISSUED', dedupeKey: `invoice.issued:${inv.id}:${r.id}`,
      vars: { studentName: studentName(inv.student, r.locale), invoiceNo: inv.number, amount: money(inv.total - inv.paidAmount), dueDate: ymd(inv.dueDate, r.locale), link: `${web()}/login` },
      channels: await pushTargets(tx, r.id) });
  },

  /** Weekly reminder for an unpaid invoice past its due date (dedupe key carries the week). */
  'invoice.overdue': async (tx, p) => {
    const inv = await tx.invoice.findUnique({ where: { id: p.invoiceId }, include: { student: true } });
    if (!inv || !['ISSUED', 'PARTIALLY_PAID'].includes(inv.status) || inv.total - inv.paidAmount <= 0) return;
    for (const r of await familyOf(tx, inv.studentId)) await notify(tx, { userId: r.id, event: 'FEE_REMINDER', dedupeKey: `invoice.overdue:${inv.id}:${p.week}:${r.id}`,
      vars: { studentName: studentName(inv.student, r.locale), invoiceNo: inv.number, amount: money(inv.total - inv.paidAmount), dueDate: ymd(inv.dueDate, r.locale), link: `${web()}/login` },
      channels: await pushTargets(tx, r.id) });
  },

  'subscription.activated': async (tx, p) => {
    const sub = await tx.subscription.findUnique({ where: { id: p.subscriptionId }, include: { package: true, student: true } });
    if (!sub) return;
    for (const r of await familyOf(tx, sub.studentId)) await notify(tx, { userId: r.id, event: 'SUBSCRIPTION_ACTIVE', dedupeKey: `subscription.activated:${sub.id}:${r.id}`,
      vars: { studentName: studentName(sub.student, r.locale), packageName: r.locale === 'si' ? (sub.package as any).nameSi ?? sub.package.nameEn : sub.package.nameEn, endsAt: ymd(sub.endsAt, r.locale) },
      channels: await pushTargets(tx, r.id) });
  },

  'subscription.expiring': async (tx, p) => {
    const sub = await tx.subscription.findUnique({ where: { id: p.subscriptionId }, include: { package: true, student: true } });
    if (!sub || sub.status !== 'ACTIVE') return;
    for (const r of await familyOf(tx, sub.studentId)) await notify(tx, { userId: r.id, event: 'SUBSCRIPTION_EXPIRING', dedupeKey: `subscription.expiring:${sub.id}:${r.id}`,
      vars: { studentName: studentName(sub.student, r.locale), packageName: r.locale === 'si' ? (sub.package as any).nameSi ?? sub.package.nameEn : sub.package.nameEn, endsAt: ymd(sub.endsAt, r.locale), link: `${web()}/login` },
      channels: await pushTargets(tx, r.id) });
  },

  'class.recording_ready': async (tx, p) => {
    const s = await tx.classSession.findUnique({ where: { id: p.sessionId }, include: { class: true } });
    if (!s) return;
    const enrolled = await tx.enrollment.findMany({ where: { classId: s.classId, status: 'ACTIVE' }, select: { studentId: true } });
    for (const { studentId } of enrolled) for (const r of await familyOf(tx, studentId)) await notify(tx, { userId: r.id, event: 'RECORDING_READY', dedupeKey: `recording:${s.id}:${r.id}`,
      vars: { className: r.locale === 'si' ? s.class.nameSi ?? s.class.nameEn : s.class.nameEn, date: ymd(s.startsAt, r.locale), link: `${web()}/login` },
      channels: await pushTargets(tx, r.id) });
  },

  /** Contact form: one email to the institute inbox, one acknowledgement to the sender (no message text echoed back). */
  'contact.submitted': async (tx, p) => {
    const m = await tx.contactMessage.findUnique({ where: { id: p.contactId } });
    if (!m) return;
    const id = stamp(p, `contact-${m.id}`);
    const inbox = ((await tx.systemSetting.findUnique({ where: { key: 'institute.contact' } }))?.value as { email?: string } | null)?.email
      ?? (((await tx.integrationConfig.findUnique({ where: { kind: 'SMTP' } }))?.publicConfig as { replyTo?: string; from?: string } | null) ?? {}).replyTo
      ?? (((await tx.integrationConfig.findUnique({ where: { kind: 'SMTP' } }))?.publicConfig as { from?: string } | null) ?? {}).from;
    await notifyAddress(tx, { event: 'CONTACT_MESSAGE', dedupeKey: `${id}:inbox`, locale: 'en', email: inbox, vars: { name: m.name, email: m.email, phone: m.phone ?? '—', message: m.message } });
    await notifyAddress(tx, { event: 'CONTACT_ACK', dedupeKey: `${id}:ack`, locale: 'si', email: m.email, vars: { name: m.name } });
  },
};

/** Payload fields that carry secrets; removed from the outbox row once handled. */
export const SECRET_FIELDS: Record<string, (p: Payload) => Payload> = {
  'student.approved': (p) => ({ ...p, invites: (p.invites ?? []).map((i: Payload) => ({ userId: i.userId, token: '[REDACTED]' })) }),
  'auth.password_reset_requested': (p) => ({ ...p, token: '[REDACTED]' }),
  'user.invited': (p) => ({ ...p, token: '[REDACTED]' }),
  'auth.contact_verify': (p) => ({ ...p, code: '[REDACTED]' }),
};
