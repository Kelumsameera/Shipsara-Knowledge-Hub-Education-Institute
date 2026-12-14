import { getSetting } from '../../common/settings';
import { Injectable } from '@nestjs/common';
import { DEFAULTS } from '@skh/config';
import type { ScanInput } from '@skh/validation';
import type { ScanResult } from '@skh/types';
import { PrismaService, AuthContext, Errors, audit, emit, Tx } from '../../common/core';
import { AccessService } from '../../common/access.service';
import { decide, finalize, parseQr, signDigitalQr, verifyDigitalQr, MIN_STAY_MS } from './attendance.logic';
import { dispatchNow } from '@skh/worker/dist/dispatch';
import type { Response } from 'express';
import { sendPrivateInline, sendPrivateInlineBytes, mimeOf } from '../../common/files';

/** [start, end) of the Asia/Colombo calendar day containing `d` (UTC+05:30, no DST). */
export function colomboDay(d: Date) {
  const [y, m, day] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(d).split('-').map(Number);
  const from = new Date(Date.UTC(y, m - 1, day) - 330 * 60_000);
  return { from, to: new Date(from.getTime() + 86_400_000) };
}

const qrKey = () => {
  const k = process.env.QR_SIGNING_SECRET;
  if (!k || k.length < 32) throw new Error('QR_SIGNING_SECRET must be at least 32 chars');
  return k;
};
const OFFLINE_MAX_AGE_MS = 72 * 3600_000;
const CLOCK_SKEW_MS = 5 * 60_000;

@Injectable()
export class AttendanceService {
  constructor(private db: PrismaService, private access: AccessService) {}

  /** Issues a short-lived signed QR for the logged-in student's digital ID card. */
  async issueDigitalQr(auth: AuthContext) {
    if (!auth.studentId) throw Errors.forbidden();
    const s = await this.db.student.findUniqueOrThrow({ where: { id: auth.studentId }, select: { qrSecret: true, status: true } });
    if (s.status !== 'ACTIVE') throw Errors.forbidden('STUDENT_NOT_ACTIVE');
    const exp = Math.floor(Date.now() / 1000) + DEFAULTS.qrTokenTtlSeconds;
    return { qr: signDigitalQr(qrKey(), auth.studentId, s.qrSecret, exp), expiresAt: new Date(exp * 1000).toISOString() };
  }

  async openSession(auth: AuthContext, sessionId: string, open: boolean) {
    await this.db.$transaction(async (tx) => {
      const session = await this.access.assertAttendanceSession(auth, sessionId, 'attendance.scan', tx);
      if (['CANCELLED', 'RESCHEDULED'].includes(session.status)) throw Errors.conflict('SESSION_CANCELLED');
      if (open) {
        await tx.classSession.update({ where: { id: sessionId }, data: { attendanceOpen: true, status: session.status === 'SCHEDULED' ? 'READY' : session.status } });
      } else {
        await this.finalizeSession(tx, session);
      }
      await audit(tx, auth, open ? 'attendance.session_opened' : 'attendance.session_closed', 'ClassSession', sessionId);
    });
  }

  /** Sessions the scanner may record attendance for today. */
  async activeSessions(auth: AuthContext) {
    const now = Date.now();
    // Today's Colombo calendar day (UTC+05:30), widened by the old ±2 h window around now.
    const off = 330 * 60_000;
    const dayStart = Math.floor((now + off) / 86_400_000) * 86_400_000 - off;
    const from = Math.min(dayStart, now - 2 * 3600_000), to = Math.max(dayStart + 86_400_000, now + 2 * 3600_000);
    const sessions = await this.db.classSession.findMany({
      where: {
        startsAt: { lt: new Date(to) }, endsAt: { gt: new Date(from) },
        status: { notIn: ['CANCELLED', 'RESCHEDULED'] },
        class: auth.branchIds === null ? {} : { branchId: { in: auth.branchIds } },
        ...(auth.role === 'TEACHER' || auth.role === 'ASSISTANT_TEACHER' ? {
          OR: auth.teacherId ? [
            { class: { teachers: { some: { teacherId: auth.teacherId } } } },
            { substituteTeacherId: auth.teacherId },
          ] : [],
        } : {}),
      },
      include: { class: { select: { id: true, code: true, nameEn: true, nameSi: true, branchId: true } }, classroom: { select: { name: true } } },
      orderBy: { startsAt: 'asc' },
    });
    return sessions;
  }

  async scan(auth: AuthContext, input: ScanInput): Promise<ScanResult> {
    const session = await this.access.assertAttendanceSession(auth, input.sessionId, 'attendance.scan');
    // Authorized replays return the original outcome without creating a second event.
    const prior = await this.db.attendanceEvent.findUnique({ where: { idempotencyKey: input.idempotencyKey }, include: { student: true } });
    if (prior) {
      if (prior.recordedById !== auth.userId || prior.sessionId !== session.id) throw Errors.conflict('IDEMPOTENCY_KEY_REUSED');
      const sum = await this.db.attendanceSummary.findUnique({ where: { sessionId_studentId: { sessionId: prior.sessionId, studentId: prior.studentId } } });
      return { status: 'DUPLICATE', studentName: prior.student.preferredName ?? prior.student.fullNameEn, studentNo: prior.student.studentNo, attendanceStatus: sum?.status ?? 'PENDING_VERIFICATION', at: prior.deviceTime.toISOString() };
    }

    if (['CANCELLED', 'RESCHEDULED'].includes(session.status)) throw Errors.conflict('SESSION_CANCELLED');
    if (!input.offline && !session.attendanceOpen) throw Errors.conflict('errors.sessionClosed');

    // Resolve the student. Possession of a QR alone only identifies — the scanner's own permission authorises.
    let student;
    if (input.qr) {
      const p = parseQr(qrKey(), input.qr, Math.floor(Date.now() / 1000), input.offline ? Math.floor(OFFLINE_MAX_AGE_MS / 1000) : 15);
      if (p.kind === 'invalid') throw Errors.badRequest(p.reason);
      if (p.kind === 'student') {
        student = await this.db.student.findUnique({ where: { id: p.studentId } });
        // An offline scan is judged by the time it was made, not by when it was uploaded.
        const reason = student && verifyDigitalQr(qrKey(), p, student.qrSecret, Math.floor((input.offline ? input.deviceTime.getTime() : Date.now()) / 1000), input.offline ? CLOCK_SKEW_MS / 1000 : 15);
        if (reason) throw Errors.badRequest(reason);
      } else student = await this.db.student.findUnique({ where: { qrSecret: p.qrSecret } });
    } else {
      student = await this.db.student.findUnique({ where: { studentNo: input.studentNo!.toUpperCase().trim() } });
    }
    if (!student || student.deletedAt) throw Errors.notFound('STUDENT_NOT_FOUND');
    if (student.status !== 'ACTIVE') throw Errors.conflict('STUDENT_NOT_ACTIVE');
    // Enrolment is authoritative (a student from another branch may attend a class they are enrolled in).
    const enrolled = await this.db.enrollment.findUnique({ where: { studentId_classId: { studentId: student.id, classId: session.classId } } });
    if (!enrolled || enrolled.status !== 'ACTIVE') throw Errors.forbidden('errors.notEnrolled');

    // Time handling: trust server time for live scans; for offline scans use device time but flag anomalies.
    const now = new Date();
    let at = input.offline ? input.deviceTime : now;
    let needsReview = false;
    if (input.offline) {
      if (at.getTime() > now.getTime() + CLOCK_SKEW_MS || now.getTime() - at.getTime() > OFFLINE_MAX_AGE_MS) { needsReview = true; at = now; }
      if (at < new Date(session.startsAt.getTime() - 2 * 3600_000) || at > new Date(session.endsAt.getTime() + 2 * 3600_000)) needsReview = true;
    }
    const isDelayed = input.offline && now.getTime() - input.deviceTime.getTime() > 60_000;
    const grace = (await getSetting(this.db, 'settings.attendance')).lateGraceMinutes;

    const extra = { studentId: student.id, direction: input.direction, className: session.class.nameEn, classNameSi: session.class.nameSi, hasPhoto: !!student.photoKey || !!(await this.db.studentPhoto.findUnique({ where: { studentId: student.id }, select: { studentId: true } })) };
    let eventId: string | null = null;
    const result: ScanResult = await this.db.$transaction(async (tx) => {
      const current = await this.access.assertAttendanceSession(auth, session.id, 'attendance.scan', tx);
      if (['CANCELLED', 'RESCHEDULED'].includes(current.status)) throw Errors.conflict('SESSION_CANCELLED');
      if (!input.offline && !current.attendanceOpen) throw Errors.conflict('errors.sessionClosed');
      const prev = await tx.attendanceSummary.findUnique({ where: { sessionId_studentId: { sessionId: session.id, studentId: student!.id } } });
      const d = decide(prev, input.direction, at, current, grace);
      const name = student!.preferredName ?? student!.fullNameEn;
      if (!d.ok) {
        if (d.code === 'TOO_SOON') {
          // Early check-out is not a duplicate: nothing was recorded, and the student can check out after the minimum stay.
          const allowedAt = new Date(prev!.checkInAt!.getTime() + MIN_STAY_MS);
          return { status: 'TOO_SOON' as const, studentName: name, studentNo: student!.studentNo, attendanceStatus: prev!.status, at: prev!.checkInAt!.toISOString(), checkOutAllowedAt: allowedAt.toISOString(), minStayMinutes: Math.round(MIN_STAY_MS / 60_000), ...extra };
        }
        if (d.code === 'DUPLICATE_CHECK_IN' || d.code === 'ALREADY_CHECKED_OUT') {
          return { status: 'DUPLICATE' as const, studentName: name, studentNo: student!.studentNo, attendanceStatus: prev!.status, at: (d.code === 'DUPLICATE_CHECK_IN' ? prev!.checkInAt : prev!.checkOutAt ?? prev!.checkInAt ?? at)!.toISOString(), ...extra };
        }
        throw Errors.conflict(d.code);
      }
      const status = needsReview ? 'PENDING_VERIFICATION' : d.status;
      const ev = await tx.attendanceEvent.create({
        data: {
          idempotencyKey: input.idempotencyKey, sessionId: session.id, studentId: student!.id, type: d.eventType,
          source: input.offline ? 'OFFLINE_SYNC' : input.qr ? (input.qr.startsWith('C1') ? 'QR_CARD' : 'QR_DIGITAL') : 'MANUAL_ID',
          recordedById: auth.userId, deviceTime: input.deviceTime, isDelayed, needsReview,
        },
      });
      await tx.attendanceSummary.upsert({
        where: { sessionId_studentId: { sessionId: session.id, studentId: student!.id } },
        create: { sessionId: session.id, studentId: student!.id, status: status as never, checkInAt: d.checkInAt, checkOutAt: d.checkOutAt },
        update: { status: status as never, checkInAt: d.checkInAt, checkOutAt: d.checkOutAt },
      });
      await audit(tx, auth, 'attendance.scanned', 'AttendanceEvent', ev.id, { sessionId: session.id, studentId: student!.id, status });
      // Notification goes to the outbox — never block the scan on SMS delivery.
      await emit(tx, d.eventType === 'CHECK_IN' ? 'attendance.check_in' : 'attendance.check_out',
        { eventId: ev.id, studentId: student!.id, sessionId: session.id, at: at.toISOString(), delayed: isDelayed },
        `attendance:${ev.id}`);
      eventId = ev.id;
      return { status: needsReview ? 'PENDING_REVIEW' as const : 'RECORDED' as const, studentName: name, studentNo: student!.studentNo, attendanceStatus: status, at: at.toISOString(), ...extra };
    });
    if (eventId) result.notification = await this.notifyNow(eventId);
    return result;
  }

  async scanPhoto(auth: AuthContext, sessionId: string, studentId: string, res: Response) {
    const session = await this.access.assertAttendanceSession(auth, sessionId, 'attendance.scan');
    const enrolled = await this.db.enrollment.findFirst({ where: { studentId, classId: session.classId, status: 'ACTIVE', student: { deletedAt: null } }, select: { student: { select: { status: true, photoKey: true, photo: { select: { data: true, mimeType: true } } } } } });
    const s = enrolled?.student;
    if (!s || s.status !== 'ACTIVE' || (!s.photo && !s.photoKey)) throw Errors.notFound();
    if (s.photo) return sendPrivateInlineBytes(res, s.photo.data, 'student-photo', s.photo.mimeType);
    const ext = s.photoKey!.split('.').pop()!.toLowerCase();
    return sendPrivateInline(res, s.photoKey!.replace(/\.\w+$/, ''), `student-photo.${ext}`, mimeOf(`x.${ext}`));
  }

  /**
   * Parent notification right after the scan commits: in-app notifications are created now and SMS/email/push
   * are sent in the background. If anything fails here the durable outbox row stays for the worker,
   * and the notification dedupe key (<eventId>:<userId>) prevents a second copy.
   */
  private async notifyNow(eventId: string): Promise<NonNullable<ScanResult['notification']>> {
    try {
      const ob = await this.db.outboxEvent.findUnique({ where: { dedupeKey: `attendance:${eventId}` }, select: { id: true } });
      if (!ob) return { status: 'QUEUED', parents: 0, external: 0 };
      const r = await dispatchNow(this.db as never, ob.id, undefined, { deferDelivery: true });
      if (!r.claimed) return { status: 'QUEUED', parents: 0, external: 0 };
      return { status: r.notified ? 'SENT' : 'NONE', parents: r.notified, external: r.deliveries };
    } catch {
      return { status: 'QUEUED', parents: 0, external: 0 };
    }
  }

  /** Authorised correction: appends a CORRECTION event, never rewrites history. */
  async correct(auth: AuthContext, sessionId: string, studentId: string, status: string, reason: string) {
    await this.db.$transaction(async (tx: Tx) => {
      const session = await this.access.assertAttendanceSession(auth, sessionId, 'attendance.correct', tx);
      if (auth.role === 'TEACHER' || auth.role === 'ASSISTANT_TEACHER') {
        const enrolled = await tx.enrollment.findFirst({
          where: { studentId, classId: session.classId, status: 'ACTIVE', student: { deletedAt: null } },
          select: { studentId: true },
        });
        if (!enrolled) throw Errors.forbidden('errors.notEnrolled');
      }
      const prev = await tx.attendanceSummary.findUnique({ where: { sessionId_studentId: { sessionId, studentId } } });
      // Students who have left the class can still be corrected; students who never belonged to it cannot.
      if (!prev && !(await tx.enrollment.count({ where: { studentId, classId: session.classId } }))) throw Errors.forbidden('errors.notEnrolled');
      await tx.attendanceEvent.create({
        data: { idempotencyKey: `corr:${sessionId}:${studentId}:${Date.now()}`, sessionId, studentId, type: 'CORRECTION', source: 'CORRECTION', recordedById: auth.userId, deviceTime: new Date(), reason },
      });
      await tx.attendanceSummary.upsert({
        where: { sessionId_studentId: { sessionId, studentId } },
        create: { sessionId, studentId, status: status as never },
        update: { status: status as never },
      });
      await audit(tx, auth, 'attendance.corrected', 'AttendanceSummary', `${sessionId}:${studentId}`, { from: prev?.status, to: status, reason });
    });
  }

  /** On close: mark enrolled students without a check-in as absent and flag missing check-outs. */
  private async finalizeSession(tx: Tx, session: { id: string; classId: string; startsAt: Date }) {
    const { id: sessionId, classId } = session;
    const grace = (await getSetting(this.db, 'settings.attendance')).lateGraceMinutes;
    const enrolled = await tx.enrollment.findMany({ where: { classId, status: 'ACTIVE' }, select: { studentId: true } });
    const summaries = await tx.attendanceSummary.findMany({ where: { sessionId } });
    const byStudent = new Map(summaries.map((s) => [s.studentId, s]));
    // What staff decided stands, unless the student was scanned again afterwards.
    const events = await tx.attendanceEvent.findMany({ where: { sessionId }, orderBy: { serverReceivedAt: 'asc' }, select: { studentId: true, type: true } });
    const lastEvent = new Map(events.map((e) => [e.studentId, e.type]));
    const absent: string[] = [];
    for (const { studentId } of enrolled) {
      const s = byStudent.get(studentId);
      if (s && ['EXCUSED', 'CORRECTED', 'PENDING_VERIFICATION'].includes(s.status)) continue;
      const corrected = !!s && lastEvent.get(studentId) === 'CORRECTION';
      const final = corrected ? s.status : finalize(s ?? null, session, grace);
      if (!corrected) await tx.attendanceSummary.upsert({ where: { sessionId_studentId: { sessionId, studentId } }, create: { sessionId, studentId, status: final as never }, update: { status: final as never } });
      if (final === 'ABSENT' && !s?.checkInAt) absent.push(studentId);
    }
    // A session can be reopened and closed again; families hear about an absence once.
    await tx.outboxEvent.createMany({ data: absent.map((studentId) => ({ type: 'attendance.absent', payload: { studentId, sessionId }, dedupeKey: `absent:${sessionId}:${studentId}` })), skipDuplicates: true });
    await tx.classSession.update({ where: { id: sessionId }, data: { status: 'COMPLETED', attendanceOpen: false } });
  }

  async sessionRoster(auth: AuthContext, sessionId: string) {
    const session = await this.access.assertAttendanceSession(auth, sessionId, 'attendance.read');
    const [enrolled, summaries] = await Promise.all([
      this.db.enrollment.findMany({ where: { classId: session.classId, status: 'ACTIVE' }, select: { student: { select: { id: true, studentNo: true, fullNameEn: true, fullNameSi: true, preferredName: true } } } }),
      this.db.attendanceSummary.findMany({ where: { sessionId } }),
    ]);
    const m = new Map(summaries.map((s) => [s.studentId, s]));
    return enrolled.map(({ student }) => ({ ...student, attendance: m.get(student.id) ?? null }));
  }

  /** Student/parent view of a student's attendance history. */
  async studentHistory(auth: AuthContext, studentId: string, from?: Date, to?: Date) {
    await this.access.assertStudent(auth, studentId, 'view');
    return this.db.attendanceSummary.findMany({
      where: { studentId, session: { startsAt: { gte: from ?? new Date(Date.now() - 31 * 86_400_000), lte: to ?? new Date() } } },
      include: { session: { select: { startsAt: true, endsAt: true, class: { select: { nameEn: true, nameSi: true, code: true } } } } },
      orderBy: { session: { startsAt: 'desc' } },
    });
  }

  /** Live monitor: today's sessions in the actor's scope with current counts. Classroom check-out ≠ leaving the institute. */
  /** Branch scope plus, for teachers, only their own classes. */
  private classScope(auth: AuthContext) {
    return {
      ...(auth.branchIds ? { branchId: { in: auth.branchIds } } : {}),
      ...(auth.role === 'TEACHER' || auth.role === 'ASSISTANT_TEACHER' ? { teachers: { some: { teacherId: auth.teacherId ?? '-' } } } : {}),
    };
  }

  /** Attendance records across sessions, newest first, filterable; scoped server-side. */
  async records(auth: AuthContext, q: { page: number; pageSize: number; q?: string; status?: string; classId?: string; from?: Date; to?: Date }) {
    const where: any = {
      session: { class: this.classScope(auth), ...(q.classId ? { classId: q.classId } : {}), ...(q.from || q.to ? { startsAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lt: new Date(q.to.getTime() + 86_400_000) } : {}) } } : {}) },
      ...(q.status ? { status: q.status } : {}),
      ...(q.q ? { student: { OR: [{ fullNameEn: { contains: q.q, mode: 'insensitive' } }, { fullNameSi: { contains: q.q } }, { studentNo: { contains: q.q, mode: 'insensitive' } }] } } : {}),
    };
    const [data, total] = await Promise.all([
      this.db.attendanceSummary.findMany({ where, skip: (q.page - 1) * q.pageSize, take: q.pageSize, orderBy: [{ session: { startsAt: 'desc' } }, { student: { fullNameEn: 'asc' } }],
        select: { sessionId: true, studentId: true, status: true, checkInAt: true, checkOutAt: true, updatedAt: true,
          student: { select: { studentNo: true, fullNameEn: true, fullNameSi: true } },
          session: { select: { startsAt: true, class: { select: { id: true, code: true, nameEn: true, nameSi: true } } } } } }),
      this.db.attendanceSummary.count({ where }),
    ]);
    return { data, meta: { page: q.page, pageSize: q.pageSize, total } };
  }

  /** The correction trail (append-only CORRECTION events) with who made each change and why. */
  async corrections(auth: AuthContext, q: { page: number; pageSize: number; q?: string; from?: Date; to?: Date }) {
    const where: any = {
      type: 'CORRECTION', session: { class: this.classScope(auth) },
      ...(q.from || q.to ? { serverReceivedAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lt: new Date(q.to.getTime() + 86_400_000) } : {}) } } : {}),
      ...(q.q ? { student: { OR: [{ fullNameEn: { contains: q.q, mode: 'insensitive' } }, { studentNo: { contains: q.q, mode: 'insensitive' } }] } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.attendanceEvent.findMany({ where, skip: (q.page - 1) * q.pageSize, take: q.pageSize, orderBy: { serverReceivedAt: 'desc' },
        select: { id: true, serverReceivedAt: true, reason: true, sessionId: true, studentId: true, recordedById: true,
          student: { select: { studentNo: true, fullNameEn: true, fullNameSi: true } },
          session: { select: { startsAt: true, class: { select: { code: true, nameEn: true, nameSi: true } } } } } }),
      this.db.attendanceEvent.count({ where }),
    ]);
    // Before/after status lives in the audit record written in the same transaction.
    const audits = await this.db.auditLog.findMany({ where: { action: 'attendance.corrected', resourceId: { in: rows.map((r) => `${r.sessionId}:${r.studentId}`) } }, select: { resourceId: true, changes: true, createdAt: true } });
    const users = await this.db.user.findMany({ where: { id: { in: rows.map((r) => r.recordedById).filter(Boolean) as string[] } }, select: { id: true, displayName: true } });
    const names = new Map(users.map((u) => [u.id, u.displayName]));
    const data = rows.map((r) => {
      const a = audits.filter((x) => x.resourceId === `${r.sessionId}:${r.studentId}`).sort((x, y) => Math.abs(x.createdAt.getTime() - r.serverReceivedAt.getTime()) - Math.abs(y.createdAt.getTime() - r.serverReceivedAt.getTime()))[0];
      const ch = (a?.changes ?? {}) as { from?: string; to?: string };
      return { ...r, recordedBy: r.recordedById ? names.get(r.recordedById) ?? null : null, from: ch.from ?? null, to: ch.to ?? null };
    });
    return { data, meta: { page: q.page, pageSize: q.pageSize, total } };
  }

  async live(auth: AuthContext) {
    const { from, to } = colomboDay(new Date());
    const sessions = await this.db.classSession.findMany({
      where: {
        startsAt: { gte: from, lt: to },
        class: this.classScope(auth),
      },
      include: { class: { select: { id: true, code: true, nameEn: true, nameSi: true, _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } } } }, classroom: { select: { name: true } } },
      orderBy: { startsAt: 'asc' },
    });
    const counts = await this.db.attendanceSummary.groupBy({ by: ['sessionId', 'status'], where: { sessionId: { in: sessions.map((s) => s.id) } }, _count: true });
    return sessions.map((s) => {
      const c = Object.fromEntries(counts.filter((x) => x.sessionId === s.id).map((x) => [x.status, x._count]));
      const inRoom = (c.CHECKED_IN ?? 0) + (c.LATE ?? 0);
      return {
        id: s.id, startsAt: s.startsAt, endsAt: s.endsAt, status: s.status, attendanceOpen: s.attendanceOpen, classroom: s.classroom?.name ?? null,
        class: { id: s.class.id, code: s.class.code, nameEn: s.class.nameEn, nameSi: s.class.nameSi }, expected: s.class._count.enrollments,
        counts: { inClass: inRoom, late: c.LATE ?? 0, checkedOut: (c.CHECKED_OUT ?? 0) + (c.EARLY_DEPARTURE ?? 0), earlyDeparture: c.EARLY_DEPARTURE ?? 0,
          absent: c.ABSENT ?? 0, missingCheckout: c.MISSING_CHECKOUT ?? 0, pendingReview: c.PENDING_VERIFICATION ?? 0, present: c.PRESENT ?? 0 },
      };
    });
  }

  /** Per-student attendance report for a class over a date range. */
  async classReport(auth: AuthContext, classId: string, from: Date, to: Date) {
    await this.access.assertClass(auth, classId, 'attendance.read');
    const sessions = await this.db.classSession.findMany({ where: { classId, startsAt: { gte: from, lte: to }, status: { notIn: ['CANCELLED', 'RESCHEDULED'] } }, select: { id: true, startsAt: true }, orderBy: { startsAt: 'asc' } });
    const rows = await this.db.attendanceSummary.findMany({ where: { sessionId: { in: sessions.map((s) => s.id) } }, select: { sessionId: true, studentId: true, status: true } });
    const students = await this.db.enrollment.findMany({ where: { classId, status: { in: ['ACTIVE', 'COMPLETED'] } }, select: { student: { select: { id: true, studentNo: true, fullNameEn: true, fullNameSi: true } } } });
    const attended = new Set(['PRESENT', 'LATE', 'CHECKED_IN', 'CHECKED_OUT', 'EARLY_DEPARTURE', 'MISSING_CHECKOUT']);
    return {
      sessions,
      students: students.map(({ student }) => {
        const mine = rows.filter((r) => r.studentId === student.id);
        const present = mine.filter((r) => attended.has(r.status)).length;
        return { ...student, statuses: Object.fromEntries(mine.map((r) => [r.sessionId, r.status])), present, late: mine.filter((r) => r.status === 'LATE').length,
          absent: mine.filter((r) => r.status === 'ABSENT').length, percentage: sessions.length ? Math.round((present / sessions.length) * 100) : null };
      }),
    };
  }
}
