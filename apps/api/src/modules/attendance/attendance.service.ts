import { Injectable } from '@nestjs/common';
import { DEFAULTS } from '@skh/config';
import type { ScanInput } from '@skh/validation';
import type { ScanResult } from '@skh/types';
import { PrismaService, AuthContext, Errors, audit, emit, Tx } from '../../common/core';
import { AccessService } from '../../common/access.service';
import { decide, finalize, parseQr, signDigitalQr } from './attendance.logic';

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
    return { qr: signDigitalQr(qrKey(), s.qrSecret, exp), expiresAt: new Date(exp * 1000).toISOString() };
  }

  async openSession(auth: AuthContext, sessionId: string, open: boolean) {
    const session = await this.db.classSession.findUnique({ where: { id: sessionId } });
    if (!session) throw Errors.notFound();
    await this.access.assertClass(auth, session.classId, 'attendance.scan');
    if (['CANCELLED', 'RESCHEDULED'].includes(session.status)) throw Errors.conflict('SESSION_CANCELLED');
    await this.db.classSession.update({ where: { id: sessionId }, data: { attendanceOpen: open, status: open && session.status === 'SCHEDULED' ? 'READY' : session.status } });
    await audit(this.db, auth, open ? 'attendance.session_opened' : 'attendance.session_closed', 'ClassSession', sessionId);
    if (!open) await this.finalizeSession(sessionId);
  }

  /** Sessions the scanner may record attendance for today. */
  async activeSessions(auth: AuthContext) {
    const now = Date.now();
    const sessions = await this.db.classSession.findMany({
      where: {
        startsAt: { lte: new Date(now + 2 * 3600_000) }, endsAt: { gte: new Date(now - 2 * 3600_000) },
        status: { notIn: ['CANCELLED', 'RESCHEDULED'] },
        class: {
          ...(auth.branchIds ? { branchId: { in: auth.branchIds } } : {}),
          ...(auth.role === 'TEACHER' || auth.role === 'ASSISTANT_TEACHER' ? { teachers: { some: { teacherId: auth.teacherId } } } : {}),
        },
      },
      include: { class: { select: { id: true, code: true, nameEn: true, nameSi: true, branchId: true } }, classroom: { select: { name: true } } },
      orderBy: { startsAt: 'asc' },
    });
    return sessions;
  }

  async scan(auth: AuthContext, input: ScanInput): Promise<ScanResult> {
    // Idempotency first: a replayed key returns the original outcome and never creates a second event.
    const prior = await this.db.attendanceEvent.findUnique({ where: { idempotencyKey: input.idempotencyKey }, include: { student: true } });
    if (prior) {
      if (prior.recordedById !== auth.userId) throw Errors.conflict('IDEMPOTENCY_KEY_REUSED');
      const sum = await this.db.attendanceSummary.findUnique({ where: { sessionId_studentId: { sessionId: prior.sessionId, studentId: prior.studentId } } });
      return { status: 'DUPLICATE', studentName: prior.student.preferredName ?? prior.student.fullNameEn, studentNo: prior.student.studentNo, attendanceStatus: sum?.status ?? 'PENDING_VERIFICATION', at: prior.deviceTime.toISOString() };
    }

    const session = await this.db.classSession.findUnique({ where: { id: input.sessionId }, include: { class: true } });
    if (!session) throw Errors.notFound('SESSION_NOT_FOUND');
    await this.access.assertClass(auth, session.classId, 'attendance.scan');
    if (['CANCELLED', 'RESCHEDULED'].includes(session.status)) throw Errors.conflict('SESSION_CANCELLED');
    if (!input.offline && !session.attendanceOpen) throw Errors.conflict('errors.sessionClosed');

    // Resolve the student. Possession of a QR alone only identifies — the scanner's own permission authorises.
    let student;
    if (input.qr) {
      const p = parseQr(qrKey(), input.qr, Math.floor(Date.now() / 1000), input.offline ? Math.floor(OFFLINE_MAX_AGE_MS / 1000) : 15);
      if (p.kind === 'invalid') throw Errors.badRequest(p.reason);
      student = await this.db.student.findUnique({ where: { qrSecret: p.qrSecret } });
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
    const grace = Number(process.env.LATE_GRACE_MINUTES ?? DEFAULTS.lateGraceMinutes);

    return this.db.$transaction(async (tx) => {
      // Serialise concurrent scans of the same student in the same session.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${session.id + ':' + student!.id}))`;
      const prev = await tx.attendanceSummary.findUnique({ where: { sessionId_studentId: { sessionId: session.id, studentId: student!.id } } });
      const d = decide(prev, input.direction, at, session, grace);
      const name = student!.preferredName ?? student!.fullNameEn;
      if (!d.ok) {
        if (d.code === 'DUPLICATE_CHECK_IN' || d.code === 'ALREADY_CHECKED_OUT' || d.code === 'TOO_SOON') {
          return { status: 'DUPLICATE' as const, studentName: name, studentNo: student!.studentNo, attendanceStatus: prev!.status, at: at.toISOString() };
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
      // Notification goes to the outbox — never block the scan on SMS delivery.
      await emit(tx, d.eventType === 'CHECK_IN' ? 'attendance.check_in' : 'attendance.check_out',
        { eventId: ev.id, studentId: student!.id, sessionId: session.id, at: at.toISOString(), delayed: isDelayed },
        `attendance:${ev.id}`);
      return { status: needsReview ? 'PENDING_REVIEW' as const : 'RECORDED' as const, studentName: name, studentNo: student!.studentNo, attendanceStatus: status, at: at.toISOString() };
    });
  }

  /** Authorised correction: appends a CORRECTION event, never rewrites history. */
  async correct(auth: AuthContext, sessionId: string, studentId: string, status: string, reason: string) {
    const session = await this.db.classSession.findUnique({ where: { id: sessionId } });
    if (!session) throw Errors.notFound();
    await this.access.assertClass(auth, session.classId, 'attendance.correct');
    await this.db.$transaction(async (tx: Tx) => {
      const prev = await tx.attendanceSummary.findUnique({ where: { sessionId_studentId: { sessionId, studentId } } });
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
  async finalizeSession(sessionId: string) {
    const session = await this.db.classSession.findUniqueOrThrow({ where: { id: sessionId } });
    const enrolled = await this.db.enrollment.findMany({ where: { classId: session.classId, status: 'ACTIVE' }, select: { studentId: true } });
    const summaries = await this.db.attendanceSummary.findMany({ where: { sessionId } });
    const byStudent = new Map(summaries.map((s) => [s.studentId, s]));
    await this.db.$transaction(async (tx) => {
      for (const { studentId } of enrolled) {
        const s = byStudent.get(studentId);
        if (s && ['EXCUSED', 'CORRECTED', 'PENDING_VERIFICATION'].includes(s.status)) continue;
        const final = finalize(s ?? null);
        await tx.attendanceSummary.upsert({ where: { sessionId_studentId: { sessionId, studentId } }, create: { sessionId, studentId, status: final as never }, update: { status: final as never } });
        if (final === 'ABSENT') await emit(tx, 'attendance.absent', { studentId, sessionId }, `absent:${sessionId}:${studentId}`);
      }
      await tx.classSession.update({ where: { id: sessionId }, data: { status: 'COMPLETED', attendanceOpen: false } });
    });
  }

  async sessionRoster(auth: AuthContext, sessionId: string) {
    const session = await this.db.classSession.findUnique({ where: { id: sessionId } });
    if (!session) throw Errors.notFound();
    await this.access.assertClass(auth, session.classId, 'attendance.read');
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
}
