import { createHash } from 'crypto';
import { Prisma } from '@skh/database';
import type { Locale } from '@skh/i18n';
import { t } from '@skh/i18n';
import { notify, timeFor, dateFor } from './notify';

type Tx = Prisma.TransactionClient;
type Payload = Record<string, any>;
const web = () => (process.env.PUBLIC_WEB_URL ?? process.env.WEB_ORIGIN ?? 'http://localhost:3000').split(',')[0];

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

async function className(tx: Tx, sessionOrClass: { sessionId?: string; classId?: string }) {
  if (sessionOrClass.sessionId) {
    const s = await tx.classSession.findUniqueOrThrow({ where: { id: sessionOrClass.sessionId }, include: { class: true } });
    return { en: s.class.nameEn, si: s.class.nameSi ?? s.class.nameEn, session: s };
  }
  const c = await tx.class.findUniqueOrThrow({ where: { id: sessionOrClass.classId! } });
  return { en: c.nameEn, si: c.nameSi ?? c.nameEn, session: null };
}
const studentName = (s: { preferredName: string | null; fullNameEn: string; fullNameSi: string | null }, l: Locale) =>
  s.preferredName ?? (l === 'si' ? s.fullNameSi ?? s.fullNameEn : s.fullNameEn);

async function attendance(tx: Tx, p: Payload, event: 'ATTENDANCE_CHECK_IN' | 'ATTENDANCE_CHECK_OUT') {
  const student = await tx.student.findUniqueOrThrow({ where: { id: p.studentId } });
  const cls = await className(tx, { sessionId: p.sessionId });
  for (const g of await guardiansOf(tx, p.studentId, true)) {
    const u = g.guardian.user!;
    const l = u.locale as Locale;
    const delayedNote = p.delayed ? ` ${t(l, 'notifications.ATTENDANCE_DELAYED_NOTE')}` : '';
    await notify(tx, {
      userId: u.id, event, dedupeKey: `${p.eventId}:${u.id}`,
      vars: { studentName: studentName(student, l), className: l === 'si' ? cls.si : cls.en, time: timeFor(p.at, l) + '' },
      channels: [{ channel: 'SMS', target: g.guardian.phone }, ...(await pushTargets(tx, u.id))],
      data: { studentId: p.studentId, sessionId: p.sessionId, delayed: !!p.delayed },
    });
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

export const handlers: Record<string, (tx: Tx, p: Payload) => Promise<void>> = {
  'attendance.check_in': (tx, p) => attendance(tx, p, 'ATTENDANCE_CHECK_IN'),
  'attendance.check_out': (tx, p) => attendance(tx, p, 'ATTENDANCE_CHECK_OUT'),

  'attendance.absent': async (tx, p) => {
    const student = await tx.student.findUniqueOrThrow({ where: { id: p.studentId } });
    const cls = await className(tx, { sessionId: p.sessionId });
    for (const g of await guardiansOf(tx, p.studentId, true)) {
      const u = g.guardian.user!, l = u.locale as Locale;
      await notify(tx, {
        userId: u.id, event: 'ATTENDANCE_ABSENT', dedupeKey: `absent:${p.sessionId}:${p.studentId}:${u.id}`,
        vars: { studentName: studentName(student, l), className: l === 'si' ? cls.si : cls.en, date: dateFor(cls.session!.startsAt, l) },
        channels: [{ channel: 'SMS', target: g.guardian.phone }, ...(await pushTargets(tx, u.id))],
      });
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
        userId: u.id, event: 'PAYMENT_RECEIVED', dedupeKey: `payment:${p.paymentId}:${u.id}`,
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

  /** Fan an announcement out to its audience: in-app + push, plus SMS when marked as an emergency. */
  'announcement.published': async (tx, p) => {
    const ann = await tx.announcement.findUnique({ where: { id: String(p.announcementId) } });
    if (!ann) return;
    const branch = ann.branchId ? { branchId: ann.branchId } : {};
    const users = new Map<string, { id: string; locale: string; phone: string | null }>();
    const add = (u: { id: string; locale: string; phone: string | null; status: string } | null | undefined, phone?: string | null) => { if (u && u.status === 'ACTIVE') users.set(u.id, { ...u, phone: u.phone ?? phone ?? null }); };
    const sel = { id: true, locale: true, phone: true, status: true } as const;
    const studentWhere = ann.audience === 'CLASS' ? { enrollments: { some: { classId: ann.classId!, status: 'ACTIVE' as const } } } : { status: 'ACTIVE' as const, ...branch };
    if (['STUDENTS', 'CLASS'].includes(ann.audience)) for (const s of await tx.student.findMany({ where: studentWhere, select: { phone: true, user: { select: sel } } })) add(s.user, s.phone);
    if (['PARENTS', 'CLASS'].includes(ann.audience)) for (const g of await tx.studentGuardian.findMany({ where: { verifiedAt: { not: null }, student: studentWhere }, select: { guardian: { select: { phone: true, user: { select: sel } } } } })) add(g.guardian.user, g.guardian.phone);
    if (ann.audience === 'TEACHERS') for (const t of await tx.teacher.findMany({ select: { user: { select: sel } } })) add(t.user);
    if (ann.audience === 'STAFF') for (const u of await tx.user.findMany({ where: { status: 'ACTIVE', roles: { some: { role: { key: { notIn: ['STUDENT', 'PARENT', 'TEACHER'] } }, ...(ann.branchId ? { OR: [{ branchId: ann.branchId }, { branchId: null }] } : {}) } } }, select: sel })) add(u);
    for (const u of users.values()) {
      const si = u.locale === 'si';
      await notify(tx, {
        userId: u.id, event: ann.isEmergency ? 'ANNOUNCEMENT_URGENT' : 'ANNOUNCEMENT', dedupeKey: `announcement:${ann.id}:${u.id}`, data: { announcementId: ann.id },
        vars: { title: si ? ann.titleSi ?? ann.titleEn : ann.titleEn, body: (si ? ann.bodySi ?? ann.bodyEn : ann.bodyEn).slice(0, 300) },
        channels: [...await pushTargets(tx, u.id), ...(ann.isEmergency ? [{ channel: 'SMS' as const, target: u.phone }] : [])],
      });
    }
  },

  /** Marks published: notify the student and guardians allowed to see results. */
  'assignment.marked': async (tx, p) => {
    const student = await tx.student.findUniqueOrThrow({ where: { id: String(p.studentId) } });
    const recipients = (await guardiansOf(tx, String(p.studentId))).filter((g) => g.canViewResults && !g.restricted).map((g) => ({ id: g.guardian.user!.id, locale: g.guardian.user!.locale as Locale }));
    if (student.userId) { const su = await tx.user.findUnique({ where: { id: student.userId } }); if (su) recipients.push({ id: su.id, locale: su.locale as Locale }); }
    for (const r of recipients) await notify(tx, { userId: r.id, event: 'ASSIGNMENT_MARKED', dedupeKey: `assignment.marked:${p.assignmentId}:${p.studentId}:${r.id}`, vars: { title: r.locale === 'si' ? String(p.titleSi) : String(p.title) }, channels: await pushTargets(tx, r.id) });
  },

  /** Invitation delivery for newly approved students and their guardians. */
  'student.approved': async (tx, p) => {
    const student = await tx.student.findUniqueOrThrow({ where: { id: p.studentId }, include: { guardians: { include: { guardian: true } } } });
    for (const inv of (p.invites ?? []) as { userId: string; token: string }[]) {
      const user = await tx.user.findUniqueOrThrow({ where: { id: inv.userId } });
      const l = user.locale as Locale;
      const isStudent = user.id === student.userId;
      const guardian = student.guardians.find((g) => g.guardian.userId === user.id)?.guardian;
      // Students often have no phone/email: their invitation goes to the guardian's phone as well.
      const phone = isStudent ? student.phone ?? student.guardians.find((g) => g.isPrimary)?.guardian.phone : guardian?.phone ?? user.phone;
      const email = isStudent ? student.email : guardian?.email ?? user.email;
      await notify(tx, {
        userId: user.id, event: isStudent ? 'INVITE_STUDENT' : 'INVITE_PARENT', dedupeKey: `invite:${p.studentId}:${user.id}`, inApp: false,
        vars: { studentName: studentName(student, l), studentNo: p.studentNo, link: `${web()}/invite?token=${encodeURIComponent(inv.token)}` },
        channels: [{ channel: 'SMS', target: phone }, { channel: 'EMAIL', target: email }],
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
    const enrolled = await tx.enrollment.findMany({ where: { classId: cls.session!.classId, status: 'ACTIVE' }, include: { student: true } });
    for (const e of enrolled) {
      const ids = [e.student.userId, ...(await guardiansOf(tx, e.studentId)).map((g) => g.guardian.userId)].filter(Boolean) as string[];
      for (const id of new Set(ids)) {
        const u = await tx.user.findUniqueOrThrow({ where: { id } }), l = u.locale as Locale;
        await notify(tx, {
          userId: id, event: 'CLASS_REMINDER', dedupeKey: `reminder:${p.sessionId}:${id}`,
          vars: { className: l === 'si' ? cls.si : cls.en, time: timeFor(cls.session!.startsAt.toISOString(), l) },
          channels: await pushTargets(tx, id), // reminders: in-app + push only (no SMS cost)
        });
      }
    }
  },

  'class.cancelled': async (tx, p) => {
    const cls = await className(tx, { sessionId: p.sessionId });
    const enrolled = await tx.enrollment.findMany({ where: { classId: cls.session!.classId, status: 'ACTIVE' } });
    for (const e of enrolled) {
      for (const g of await guardiansOf(tx, e.studentId)) {
        const u = g.guardian.user!, l = u.locale as Locale;
        await notify(tx, {
          userId: u.id, event: 'CLASS_CANCELLED', dedupeKey: `cancel:${p.sessionId}:${u.id}`,
          vars: { className: l === 'si' ? cls.si : cls.en, date: dateFor(cls.session!.startsAt, l) },
          channels: [{ channel: 'SMS', target: g.guardian.phone }, ...(await pushTargets(tx, u.id))],
        });
      }
    }
  },

  /** A one-off session (extra, revision, makeup, exam…) was added to the timetable. */
  'class.added': async (tx, p) => {
    const cls = await className(tx, { sessionId: p.sessionId });
    const s = cls.session!;
    if (s.status === 'CANCELLED' || s.startsAt.getTime() < Date.now()) return;
    const enrolled = await tx.enrollment.findMany({ where: { classId: s.classId, status: 'ACTIVE' } });
    for (const e of enrolled) {
      for (const g of await guardiansOf(tx, e.studentId)) {
        const u = g.guardian.user!, l = u.locale as Locale;
        await notify(tx, {
          userId: u.id, event: 'CLASS_ADDED', dedupeKey: `added:${p.sessionId}:${u.id}`,
          vars: { className: l === 'si' ? cls.si : cls.en, date: dateFor(s.startsAt, l), time: timeFor(s.startsAt.toISOString(), l) },
          channels: [{ channel: 'SMS', target: g.guardian.phone }, ...(await pushTargets(tx, u.id))],
        });
      }
    }
  },

  'class.rescheduled': async (tx, p) => {
    const cls = await className(tx, { sessionId: p.sessionId });
    const target = await tx.classSession.findUniqueOrThrow({ where: { id: p.newSessionId } });
    const enrolled = await tx.enrollment.findMany({ where: { classId: cls.session!.classId, status: 'ACTIVE' } });
    for (const e of enrolled) {
      for (const g of await guardiansOf(tx, e.studentId)) {
        const u = g.guardian.user!, l = u.locale as Locale;
        await notify(tx, {
          userId: u.id, event: 'CLASS_RESCHEDULED', dedupeKey: `resched:${p.sessionId}:${u.id}`,
          vars: { className: l === 'si' ? cls.si : cls.en, date: dateFor(cls.session!.startsAt, l), newDate: dateFor(target.startsAt, l), time: timeFor(target.startsAt.toISOString(), l) },
          channels: [{ channel: 'SMS', target: g.guardian.phone }, ...(await pushTargets(tx, u.id))],
        });
      }
    }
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
    } else {
      const child = user.guardian?.students[0]?.student;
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

  // Recorded for audit/analytics; no message.
  'student.registered': async () => {},
};

/** Payload fields that carry secrets; removed from the outbox row once handled. */
export const SECRET_FIELDS: Record<string, (p: Payload) => Payload> = {
  'student.approved': (p) => ({ ...p, invites: (p.invites ?? []).map((i: Payload) => ({ userId: i.userId, token: '[REDACTED]' })) }),
  'auth.password_reset_requested': (p) => ({ ...p, token: '[REDACTED]' }),
  'user.invited': (p) => ({ ...p, token: '[REDACTED]' }),
  'auth.contact_verify': (p) => ({ ...p, code: '[REDACTED]' }),
};
