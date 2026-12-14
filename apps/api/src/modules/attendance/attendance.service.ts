import { getSetting } from '../../common/settings';
import { Injectable } from '@nestjs/common';
import { DEFAULTS } from '@skh/config';
import { localToUtc } from '@skh/config/dist/timetable';
import type { ManualAttendanceInput, ScanInput } from '@skh/validation';
import type { ManualMarkResult, ScanResult } from '@skh/types';
import { PrismaService, assertBranch, AuthContext, Errors, audit, emit, Tx } from '../../common/core';
import { AccessService } from '../../common/access.service';
import { decide, deriveAttendanceSource, durationMinutes, evaluateManualTimes, finalize, parseQr, signDigitalQr, verifyDigitalQr, MIN_STAY_MS } from './attendance.logic';
import { dispatchNow } from '@skh/worker/dist/dispatch';
import type { Response } from 'express';
import { sendPrivateInline, sendPrivateInlineBytes, mimeOf } from '../../common/files';

/** A current enrollment must overlap the session, including students enrolled during class. */
function eligibleEnrollment(session: {classId: string; startsAt: Date; endsAt: Date}) {
  return { classId: session.classId, status: 'ACTIVE' as const, enrolledAt: { lt: session.endsAt },
    OR: [{ endedAt: null }, { endedAt: { gt: session.startsAt } }],
    student: { deletedAt: null, status: 'ACTIVE' as const } };
}

/**
 * Students staff may mark by hand. Like the scanner, this accepts a student who was added to the class after it ended
 * that day. Closing a session keeps the stricter rule above, so such a student is never marked absent automatically.
 */
function markableEnrollment(session: {classId: string; startsAt: Date; endsAt: Date}) {
  const until = Math.max(session.endsAt.getTime(), Math.min(colomboDay(session.startsAt).to.getTime(), Date.now() + 1000));
  return { ...eligibleEnrollment(session), enrolledAt: { lt: new Date(until) } };
}

const ATTENDED_STATUSES = new Set(['PRESENT', 'LATE', 'CHECKED_IN', 'CHECKED_OUT', 'EARLY_DEPARTURE', 'MISSING_CHECKOUT']);

export function colomboDateStr(d: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(d);
}

/** [start, end) of the Asia/Colombo calendar day containing `d` (UTC+05:30, no DST). */
export function colomboDay(d: Date) {
  const [y, m, day] = colomboDateStr(d).split('-').map(Number);
  const from = new Date(Date.UTC(y, m - 1, day) - 330 * 60_000);
  return { from, to: new Date(from.getTime() + 86_400_000) };
}

export function colomboDayRange(dateStr?: string) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return colomboDay(new Date());
  const [y, m, day] = dateStr.split('-').map(Number);
  const from = new Date(Date.UTC(y, m - 1, day) - 330 * 60_000);
  return { from, to: new Date(from.getTime() + 86_400_000) };
}

import { qrKey } from './attendance.logic';
const OFFLINE_MAX_AGE_MS = 72 * 3600_000;
const CLOCK_SKEW_MS = 5 * 60_000;

/** One family alert per student/direction per session, whether the mark came from QR or manual entry. */
const attendanceNotifyKey = (sessionId: string, studentId: string, direction: 'IN' | 'OUT') =>
  `att:${sessionId}:${studentId}:${direction}`;
const attendanceOutboxKey = (notifyKey: string) => `attendance:${notifyKey}`;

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
    const absentKeys = await this.db.$transaction(async (tx) => {
      const session = await this.access.assertAttendanceSession(auth, sessionId, 'attendance.scan', tx);
      if (['CANCELLED', 'RESCHEDULED'].includes(session.status)) throw Errors.conflict('SESSION_CANCELLED');
      let keys: string[] = [];
      if (open) {
        await tx.classSession.update({ where: { id: sessionId }, data: { attendanceOpen: true, status: session.status === 'SCHEDULED' ? 'READY' : session.status } });
      } else {
        keys = await this.finalizeSession(tx, session);
      }
      await audit(tx, auth, open ? 'attendance.session_opened' : 'attendance.session_closed', 'ClassSession', sessionId);
      return keys;
    });
    for (const key of absentKeys) await this.notifyOutboxKey(key);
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
      // A QR scan is the student's physical arrival/departure. If a manual status already exists,
      // the scan appends a real CHECK_IN/CHECK_OUT event and updates the summary; the old value stays
      // in the audit trail. Overwriting an existing QR record with a manual edit is guarded separately.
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
      // A stable key means a later manual correction for the same arrival/departure cannot notify the family twice.
      const notifyKey = attendanceNotifyKey(session.id, student!.id, input.direction);
      const outboxKey = attendanceOutboxKey(notifyKey);
      const alreadyNotified = Boolean(await tx.outboxEvent.findUnique({ where: { dedupeKey: outboxKey }, select: { id: true } }));
      if (!alreadyNotified) {
        // Notification goes to the outbox — never block the scan on SMS delivery.
        await emit(tx, d.eventType === 'CHECK_IN' ? 'attendance.check_in' : 'attendance.check_out',
          { eventId: notifyKey, studentId: student!.id, sessionId: session.id, at: at.toISOString(), delayed: isDelayed },
          outboxKey);
        eventId = notifyKey;
      }
      return { status: needsReview ? 'PENDING_REVIEW' as const : 'RECORDED' as const, studentName: name, studentNo: student!.studentNo, attendanceStatus: status, at: at.toISOString(), ...extra };
    });
    if (eventId) result.notification = await this.notifyNow(eventId);
    return result;
  }

  async scanPhoto(auth: AuthContext, sessionId: string, studentId: string, res: Response) {
    const session = await this.access.assertAttendanceSession(auth, sessionId, 'attendance.read');
    const enrolled = await this.db.enrollment.findFirst({ where: { studentId, classId: session.classId, status: { in: ['ACTIVE', 'COMPLETED'] }, student: { deletedAt: null } }, select: { student: { select: { status: true, photoKey: true, photo: { select: { data: true, mimeType: true } } } } } });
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
  private async notifyOutboxKey(dedupeKey: string): Promise<NonNullable<ScanResult['notification']>> {
    try {
      const ob = await this.db.outboxEvent.findUnique({ where: { dedupeKey }, select: { id: true } });
      if (!ob) return { status: 'QUEUED', parents: 0, external: 0 };
      const r = await dispatchNow(this.db as never, ob.id, undefined, { deferDelivery: true });
      if (!r.claimed) return { status: 'QUEUED', parents: 0, external: 0 };
      return { status: r.notified ? 'SENT' : 'NONE', parents: r.notified, external: r.deliveries };
    } catch {
      return { status: 'QUEUED', parents: 0, external: 0 };
    }
  }

  private notifyNow(eventId: string) {
    return this.notifyOutboxKey(`attendance:${eventId}`);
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
  private async finalizeSession(tx: Tx, session: { id: string; classId: string; startsAt: Date; endsAt: Date }) {
    const { id: sessionId } = session;
    const grace = (await getSetting(this.db, 'settings.attendance')).lateGraceMinutes;
    const enrolled = await tx.enrollment.findMany({ where: eligibleEnrollment(session), select: { studentId: true } });
    const summaries = await tx.attendanceSummary.findMany({ where: { sessionId } });
    const byStudent = new Map(summaries.map((s) => [s.studentId, s]));
    // What staff decided stands, unless the student was scanned again afterwards.
    const events = await tx.attendanceEvent.findMany({ where: { sessionId }, orderBy: { serverReceivedAt: 'asc' }, select: { studentId: true, type: true } });
    const lastEvent = new Map(events.map((e) => [e.studentId, e.type]));
    const absent: string[] = [];
    for (const { studentId } of enrolled) {
      const s = byStudent.get(studentId);
      if (s && ['EXCUSED', 'CORRECTED', 'PENDING_VERIFICATION', 'ABSENT'].includes(s.status)) {
        if (s.status === 'ABSENT' && !s.checkInAt) absent.push(studentId);
        continue;
      }
      const corrected = !!s && ['CORRECTION', 'MARK_ABSENT', 'MARK_EXCUSED'].includes(lastEvent.get(studentId) ?? '');
      const final = corrected ? s.status : finalize(s ?? null, session, grace);
      if (!corrected) await tx.attendanceSummary.upsert({ where: { sessionId_studentId: { sessionId, studentId } }, create: { sessionId, studentId, status: final as never }, update: { status: final as never } });
      if (final === 'ABSENT' && !s?.checkInAt) absent.push(studentId);
    }
    // A session can be reopened and closed again; families hear about an absence once.
    const keys = absent.map((studentId) => `absent:${sessionId}:${studentId}`);
    await tx.outboxEvent.createMany({ data: absent.map((studentId) => ({ type: 'attendance.absent', payload: { studentId, sessionId }, dedupeKey: `absent:${sessionId}:${studentId}` })), skipDuplicates: true });
    await tx.classSession.update({ where: { id: sessionId }, data: { status: 'COMPLETED', attendanceOpen: false } });
    return keys;
  }

  /** Authorized selectors for Manual Attendance: branches, classes, and sessions for a given Colombo date. */
  async manualContext(auth: AuthContext, q: { sessionId?: string; date?: string; branchId?: string; classId?: string }) {
    if (q.sessionId) {
      const target = await this.access.assertAttendanceSession(auth, q.sessionId, 'attendance.read');
      q = { date: colomboDateStr(target.startsAt) };
    }
    const isTeacher = auth.role === 'TEACHER' || auth.role === 'ASSISTANT_TEACHER';
    if (q.branchId) assertBranch(auth, q.branchId);
    const { from, to } = colomboDayRange(q.date);
    const branchWhere = {
      isActive: true,
      ...(auth.branchIds ? { id: { in: auth.branchIds } } : {}),
      ...(isTeacher ? { classes: { some: { isActive: true, teachers: { some: { teacherId: auth.teacherId ?? '-' } } } } } : {}),
    };
    const classWhere = {
      isActive: true,
      ...this.classScope(auth),
      ...(q.branchId ? { branchId: q.branchId } : {}),
    };
    const sessionWhere: any = {
      startsAt: { gte: from, lt: to },
      status: { notIn: ['CANCELLED', 'RESCHEDULED'] },
      class: {
        ...(auth.branchIds ? { branchId: { in: auth.branchIds } } : {}),
        ...(q.branchId ? { branchId: q.branchId } : {}),
      },
      ...(q.classId ? { classId: q.classId } : {}),
      ...(isTeacher ? {
        OR: auth.teacherId ? [
          { class: { teachers: { some: { teacherId: auth.teacherId } } } },
          { substituteTeacherId: auth.teacherId },
        ] : [],
      } : {}),
    };

    const [branches, classes, sessions] = await Promise.all([
      this.db.branch.findMany({ where: branchWhere, select: { id: true, code: true, name: true, nameSi: true }, orderBy: { name: 'asc' } }),
      this.db.class.findMany({
        where: classWhere,
        select: { id: true, code: true, nameEn: true, nameSi: true, branchId: true, mode: true },
        orderBy: [{ code: 'asc' }, { nameEn: 'asc' }],
      }),
      this.db.classSession.findMany({
        where: sessionWhere,
        include: {
          class: {
            select: {
              id: true, code: true, nameEn: true, nameSi: true, branchId: true, mode: true,
              branch: { select: { id: true, code: true, name: true, nameSi: true } },
            },
          },
          classroom: { select: { id: true, name: true } },
        },
        orderBy: { startsAt: 'asc' },
      }),
    ]);

    const summaryGroups = sessions.length
      ? await this.db.attendanceSummary.groupBy({ by: ['sessionId', 'status'], where: { sessionId: { in: sessions.map((s) => s.id) } }, _count: true })
      : [];

    const memberships = sessions.length ? await this.db.enrollment.findMany({
      where: { classId: { in: [...new Set(sessions.map(s => s.classId))] }, status: 'ACTIVE', student: { deletedAt: null, status: 'ACTIVE' } },
      select: { classId: true, enrolledAt: true, endedAt: true },
    }) : [];
    const enrichedSessions = sessions.map((s) => {
      const c = Object.fromEntries(summaryGroups.filter((g) => g.sessionId === s.id).map((g) => [g.status, g._count]));
      const marked = Object.values(c).reduce((acc, n) => acc + n, 0);
      const enrolled = memberships.filter(e => e.classId === s.classId && e.enrolledAt < s.endsAt && (!e.endedAt || e.endedAt > s.startsAt)).length;
      return {
        id: s.id,
        classId: s.classId,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        status: s.status,
        kind: s.kind,
        attendanceOpen: s.attendanceOpen,
        note: s.note,
        classroom: s.classroom,
        class: { id: s.class.id, code: s.class.code, nameEn: s.class.nameEn, nameSi: s.class.nameSi, branchId: s.class.branchId, mode: s.class.mode, branch: s.class.branch },
        counts: {
          enrolled,
          present: (c.PRESENT ?? 0) + (c.CHECKED_IN ?? 0) + (c.CHECKED_OUT ?? 0) + (c.EARLY_DEPARTURE ?? 0) + (c.MISSING_CHECKOUT ?? 0),
          late: c.LATE ?? 0,
          absent: c.ABSENT ?? 0,
          excused: c.EXCUSED ?? 0,
          notMarked: Math.max(0, enrolled - marked),
        },
      };
    });

    // A substitute has session access even if the regular class is absent from the teacher's list.
    for (const s of enrichedSessions) {
      if (!classes.some(c => c.id === s.classId)) classes.push(s.class);
      if (!branches.some(b => b.id === s.class.branchId)) branches.push(s.class.branch);
    }
    return { date: colomboDateStr(from), branches, classes, sessions: enrichedSessions };
  }

  /** Manual attendance marking, check-in/check-out, time corrections, and bulk updates (reusing QR summary & outbox). */
  async manualMark(
    auth: AuthContext,
    sessionId: string,
    body: ManualAttendanceInput,
  ): Promise<{ updated: number; finalized: boolean; results: ManualMarkResult[] }> {
    if (!auth.permissions.includes('attendance.scan') && !auth.permissions.includes('attendance.correct')) {
      throw Errors.forbidden();
    }
    if (body.finalizeAfterSave && !auth.permissions.includes('attendance.scan')) throw Errors.forbidden();
    const basePerm = auth.permissions.includes('attendance.scan') ? 'attendance.scan' : 'attendance.correct';
    const grace = (await getSetting(this.db, 'settings.attendance')).lateGraceMinutes;
    const results: ManualMarkResult[] = [];
    const pendingNotifications = new Map<string, ManualMarkResult>();

    const saved = await this.db.$transaction(async (tx: Tx) => {
      const session = await this.access.assertAttendanceSession(auth, sessionId, basePerm, tx);
      if (['CANCELLED', 'RESCHEDULED'].includes(session.status)) throw Errors.conflict('SESSION_CANCELLED');
      const now = new Date();
      const todayColombo = colomboDay(now).from.getTime();
      const sessionDayColombo = colomboDay(session.startsAt).from.getTime();
      const isHistorical = session.status === 'COMPLETED' || session.endsAt.getTime() < now.getTime() || sessionDayColombo < todayColombo;

      const studentIds = [...new Set(body.entries.map((e) => e.studentId))];
      const [enrolledRows, prevSummaries, prevEvents, activeStudents] = await Promise.all([
        tx.enrollment.findMany({ where: { ...markableEnrollment(session), studentId: { in: studentIds } }, select: { studentId: true, status: true } }),
        tx.attendanceSummary.findMany({ where: { sessionId, studentId: { in: studentIds } } }),
        tx.attendanceEvent.findMany({ where: { sessionId, studentId: { in: studentIds } }, orderBy: { serverReceivedAt: 'asc' }, select: { studentId: true, type: true, source: true, reason: true } }),
        tx.student.findMany({ where: { id: { in: studentIds }, deletedAt: null }, select: { id: true, status: true } }),
      ]);

      const activeStudentIds = new Set(activeStudents.filter((s) => s.status === 'ACTIVE').map((s) => s.id));
      const enrolledMap = new Map(enrolledRows.map((e) => [e.studentId, e.status]));
      const summaryMap = new Map(prevSummaries.map((s) => [s.studentId, s]));
      const eventsByStudent = new Map<string, typeof prevEvents>();
      for (const ev of prevEvents) {
        const list = eventsByStudent.get(ev.studentId) ?? [];
        list.push(ev);
        eventsByStudent.set(ev.studentId, list);
      }
      const keyOf = (studentId: string, idem: string) => `man:${sessionId}:${studentId}:${idem}`;

      // Replays are resolved from the append-only event log: no second event, audit row or notification.
      const replayed = new Map<string, (typeof prevEvents)[number]>();
      for (const entry of body.entries) {
        const key = keyOf(entry.studentId, entry.idempotencyKey);
        const prior = await tx.attendanceEvent.findUnique({
          where: { idempotencyKey: key },
          select: { sessionId: true, studentId: true, recordedById: true, type: true, source: true, reason: true },
        });
        if (!prior) continue;
        if (prior.recordedById !== auth.userId || prior.sessionId !== sessionId || prior.studentId !== entry.studentId) {
          throw Errors.conflict('IDEMPOTENCY_KEY_REUSED');
        }
        replayed.set(key, prior);
      }
      const pushReplay = (entry: ManualAttendanceInput['entries'][number], prior: (typeof prevEvents)[number]) => {
        const summ = summaryMap.get(entry.studentId) ?? null;
        const src = deriveAttendanceSource(eventsByStudent.get(entry.studentId) ?? []);
        results.push({
          studentId: entry.studentId, action: entry.action, outcome: 'DUPLICATE',
          attendanceStatus: summ?.status ?? 'NOT_MARKED', origin: src.source, source: prior.source, eventType: prior.type,
          checkInAt: summ?.checkInAt?.toISOString() ?? null, checkOutAt: summ?.checkOutAt?.toISOString() ?? null,
          reason: prior.reason,
        });
      };

      const enqueueNotification = async (
        studentId: string,
        direction: 'IN' | 'OUT',
        at: Date | null,
        res: ManualMarkResult,
        blocked: boolean,
      ) => {
        const notifyKey = attendanceNotifyKey(sessionId, studentId, direction);
        const dedupeKey = attendanceOutboxKey(notifyKey);
        const exists = await tx.outboxEvent.findUnique({ where: { dedupeKey }, select: { id: true } });
        if (blocked || !at || exists) return;
        await emit(tx, direction === 'IN' ? 'attendance.check_in' : 'attendance.check_out',
          { eventId: notifyKey, studentId, sessionId, at: at.toISOString(), delayed: false }, dedupeKey);
        pendingNotifications.set(dedupeKey, res);
      };

      const qrConflicts: string[] = [];
      const existingConflicts: string[] = [];
      let needsCorrect = false;

      for (const entry of body.entries) {
        const key = keyOf(entry.studentId, entry.idempotencyKey);
        if (replayed.has(key)) { pushReplay(entry, replayed.get(key)!); continue; }
        const sid = entry.studentId;
        const prev = summaryMap.get(sid);
        const enrStatus = enrolledMap.get(sid);
        if (!activeStudentIds.has(sid) || (!enrStatus && !prev)) throw Errors.forbidden('errors.notEnrolled');
        if (enrStatus && enrStatus !== 'ACTIVE' && !prev) throw Errors.forbidden('errors.notEnrolled');

        const srcInfo = deriveAttendanceSource(eventsByStudent.get(sid) ?? []);
        const reason = (entry.reason ?? body.reason)?.trim() || null;
        const isLiveCheckout = entry.action === 'CHECK_OUT' && !!prev?.checkInAt && !prev.checkOutAt;
        const isLiveCheckin = entry.action === 'CHECK_IN' && !prev;
        const timedCorrection = ['CHECK_IN', 'CHECK_OUT'].includes(entry.action) &&
          (!session.attendanceOpen || isHistorical) && !!(entry.checkInAt || entry.checkOutAt);

        let entryNeedsCorrect = false;
        if (entry.action === 'EDIT_TIMES' || entry.action === 'CLEAR' || session.status === 'COMPLETED' || timedCorrection) {
          needsCorrect = entryNeedsCorrect = true;
        }
        if (entry.action === 'MARK_STATUS' && (entry.status === 'ABSENT' || entry.status === 'EXCUSED') && !session.attendanceOpen) {
          needsCorrect = entryNeedsCorrect = true;
        }
        if (prev && !isLiveCheckout && !isLiveCheckin) needsCorrect = entryNeedsCorrect = true;

        const allowQr = Boolean(entry.confirmOverwriteQr ?? body.confirmOverwriteQr);
        const allowExisting = Boolean(entry.confirmOverwriteExisting ?? body.confirmOverwriteExisting ?? allowQr);
        if (allowQr || allowExisting) needsCorrect = entryNeedsCorrect = true;
        if (entryNeedsCorrect && (!prev || allowQr || allowExisting || isLiveCheckout) && (!reason || reason.length < 3)) throw Errors.badRequest('REASON_REQUIRED');
        if (!isLiveCheckout && prev) {
          if (srcInfo.hasQrRecord && !allowQr) qrConflicts.push(sid);
          else if (!allowExisting) existingConflicts.push(sid);
        }
      }

      if (needsCorrect && !auth.permissions.includes('attendance.correct')) throw Errors.forbidden();
      if (qrConflicts.length) throw Errors.conflict('QR_OVERWRITE_CONFIRM_REQUIRED', { studentIds: qrConflicts });
      if (existingConflicts.length) throw Errors.conflict('OVERWRITE_CONFIRM_REQUIRED', { studentIds: existingConflicts });

      for (const entry of body.entries) {
        const key = keyOf(entry.studentId, entry.idempotencyKey);
        if (replayed.has(key)) continue;
        const sid = entry.studentId;
        const prev = summaryMap.get(sid) ?? null;
        const reason = (entry.reason ?? body.reason)?.trim() || null;
        const explicitNotify = entry.notifyParents === true || body.notifyParents === true;
        const allowDefaultNotify = !isHistorical && entry.notifyParents !== false && body.notifyParents !== false;
        const shouldNotifyInOut = explicitNotify || allowDefaultNotify;
        const srcInfo = deriveAttendanceSource(eventsByStudent.get(sid) ?? []);
        const origin = srcInfo.hasQrRecord && (entry.action !== 'CLEAR') ? 'MIXED' : 'MANUAL';
        const idem = key;

        if (entry.action === 'CLEAR') {
          if (!prev) continue;
          if (!reason || reason.length < 3) throw Errors.badRequest('REASON_REQUIRED');
          await tx.attendanceEvent.create({
            data: { idempotencyKey: idem, sessionId, studentId: sid, type: 'CORRECTION', source: 'CORRECTION', recordedById: auth.userId, deviceTime: now, reason },
          });
          await tx.attendanceSummary.delete({ where: { sessionId_studentId: { sessionId, studentId: sid } } });
          await audit(tx, auth, 'attendance.corrected', 'AttendanceSummary', `${sessionId}:${sid}`, {
            from: prev.status, to: 'NOT_MARKED', prevCheckInAt: prev.checkInAt, prevCheckOutAt: prev.checkOutAt,
            checkInAt: null, checkOutAt: null, reason,
          });
          results.push({
            studentId: sid, action: 'CLEAR', outcome: 'CLEARED', attendanceStatus: 'NOT_MARKED',
            origin, source: 'CORRECTION', eventType: 'CORRECTION', checkInAt: null, checkOutAt: null, reason,
          });
          continue;
        }

        if (entry.action === 'CHECK_IN') {
          const at = entry.checkInAt ?? now;
          const d = decide(null, 'IN', at, session, grace);
          if (!d.ok) throw Errors.conflict(d.code);
          const isCorrection = !!prev;
          const evType = isCorrection ? 'CORRECTION' : 'MANUAL_CHECK_IN';
          const evSource = isCorrection ? 'CORRECTION' : 'MANUAL_ID';
          await tx.attendanceEvent.create({
            data: { idempotencyKey: idem, sessionId, studentId: sid, type: evType, source: evSource, recordedById: auth.userId, deviceTime: at, reason },
          });
          await tx.attendanceSummary.upsert({
            where: { sessionId_studentId: { sessionId, studentId: sid } },
            create: { sessionId, studentId: sid, status: d.status as never, checkInAt: d.checkInAt, checkOutAt: prev?.checkOutAt ?? null },
            update: { status: d.status as never, checkInAt: d.checkInAt, checkOutAt: prev?.checkOutAt ?? null },
          });
          await audit(tx, auth, isCorrection ? 'attendance.corrected' : 'attendance.manual_marked', 'AttendanceSummary', `${sessionId}:${sid}`, {
            from: prev?.status ?? null, to: d.status, prevCheckInAt: prev?.checkInAt ?? null, checkInAt: d.checkInAt,
            checkOutAt: prev?.checkOutAt ?? null, source: evSource, reason,
          });
          const res: ManualMarkResult = {
            studentId: sid, action: 'CHECK_IN', outcome: isCorrection ? 'CORRECTED' : 'RECORDED',
            attendanceStatus: d.status, origin, source: evSource, eventType: evType,
            checkInAt: d.checkInAt?.toISOString() ?? null, checkOutAt: prev?.checkOutAt?.toISOString() ?? null, reason,
          };
          results.push(res);
          if (shouldNotifyInOut) await enqueueNotification(sid, 'IN', d.checkInAt, res, !explicitNotify && !!prev?.checkInAt);
          continue;
        }

        if (entry.action === 'CHECK_OUT') {
          const at = entry.checkOutAt ?? now;
          const baseCheckIn = prev?.checkInAt ?? entry.checkInAt ?? null;
          if (!baseCheckIn) throw Errors.conflict('NOT_CHECKED_IN');
          if (at.getTime() <= baseCheckIn.getTime()) throw Errors.badRequest('END_BEFORE_START');
          const d = decide({ status: prev?.status ?? 'CHECKED_IN', checkInAt: baseCheckIn, checkOutAt: null }, 'OUT', at, session, grace);
          let nextStatus: string;
          if (d.ok) nextStatus = d.status;
          else if (d.code === 'TOO_SOON' && reason && reason.length >= 3 && auth.permissions.includes('attendance.correct')) {
            nextStatus = at.getTime() < session.endsAt.getTime() - 5 * 60_000 ? 'EARLY_DEPARTURE' : 'CHECKED_OUT';
          } else throw Errors.conflict(d.code);
          const isCorrection = !!prev?.checkOutAt;
          const evType = isCorrection ? 'CORRECTION' : 'MANUAL_CHECK_OUT';
          const evSource = isCorrection ? 'CORRECTION' : 'MANUAL_ID';
          await tx.attendanceEvent.create({
            data: { idempotencyKey: idem, sessionId, studentId: sid, type: evType, source: evSource, recordedById: auth.userId, deviceTime: at, reason },
          });
          await tx.attendanceSummary.upsert({
            where: { sessionId_studentId: { sessionId, studentId: sid } },
            create: { sessionId, studentId: sid, status: nextStatus as never, checkInAt: baseCheckIn, checkOutAt: at },
            update: { status: nextStatus as never, checkInAt: baseCheckIn, checkOutAt: at },
          });
          await audit(tx, auth, isCorrection ? 'attendance.corrected' : 'attendance.manual_marked', 'AttendanceSummary', `${sessionId}:${sid}`, {
            from: prev?.status ?? null, to: nextStatus, prevCheckInAt: prev?.checkInAt ?? null, checkInAt: baseCheckIn,
            prevCheckOutAt: prev?.checkOutAt ?? null, checkOutAt: at, source: evSource, reason,
          });
          const res: ManualMarkResult = {
            studentId: sid, action: 'CHECK_OUT', outcome: isCorrection ? 'CORRECTED' : 'RECORDED',
            attendanceStatus: nextStatus, origin, source: evSource, eventType: evType,
            checkInAt: baseCheckIn.toISOString(), checkOutAt: at.toISOString(), reason,
          };
          results.push(res);
          const existingQrOut = prevEvents.some((e) => e.studentId === sid && (e.type === 'CHECK_OUT' || e.type === 'MANUAL_CHECK_OUT'));
          if (shouldNotifyInOut) await enqueueNotification(sid, 'OUT', at, res, !explicitNotify && (!!prev?.checkOutAt || existingQrOut));
          continue;
        }

        if (entry.action === 'EDIT_TIMES') {
          const nextIn = entry.checkInAt === undefined ? (prev?.checkInAt ?? null) : entry.checkInAt;
          const nextOut = entry.checkOutAt === undefined ? (prev?.checkOutAt ?? null) : entry.checkOutAt;
          if (nextOut && !nextIn) throw Errors.conflict('NOT_CHECKED_IN');
          if (nextIn && nextOut && nextOut.getTime() <= nextIn.getTime()) throw Errors.badRequest('END_BEFORE_START');
          const evaluated = nextIn ? evaluateManualTimes(nextIn, nextOut, session, grace) : null;
          const nextStatus = entry.status ?? evaluated?.status ?? prev?.status ?? 'PRESENT';
          await tx.attendanceEvent.create({
            data: { idempotencyKey: idem, sessionId, studentId: sid, type: 'CORRECTION', source: 'CORRECTION', recordedById: auth.userId, deviceTime: nextOut ?? nextIn ?? now, reason },
          });
          await tx.attendanceSummary.upsert({
            where: { sessionId_studentId: { sessionId, studentId: sid } },
            create: { sessionId, studentId: sid, status: nextStatus as never, checkInAt: nextIn, checkOutAt: nextOut },
            update: { status: nextStatus as never, checkInAt: nextIn, checkOutAt: nextOut },
          });
          await audit(tx, auth, 'attendance.corrected', 'AttendanceSummary', `${sessionId}:${sid}`, {
            from: prev?.status ?? null, to: nextStatus, prevCheckInAt: prev?.checkInAt ?? null, checkInAt: nextIn,
            prevCheckOutAt: prev?.checkOutAt ?? null, checkOutAt: nextOut, reason,
          });
          const res: ManualMarkResult = {
            studentId: sid, action: 'EDIT_TIMES', outcome: 'CORRECTED', attendanceStatus: nextStatus,
            origin, source: 'CORRECTION', eventType: 'CORRECTION', checkInAt: nextIn?.toISOString() ?? null,
            checkOutAt: nextOut?.toISOString() ?? null, reason,
          };
          results.push(res);
          if (explicitNotify) {
            await enqueueNotification(sid, 'IN', nextIn, res, !!prev?.checkInAt);
            await enqueueNotification(sid, 'OUT', nextOut, res, !!prev?.checkOutAt);
          }
          continue;
        }

        // MARK_STATUS: PRESENT | ABSENT | LATE | EXCUSED. NOT_MARKED is the CLEAR action.
        const nextStatus = entry.status ?? 'PRESENT';
        const nextIn = prev?.checkInAt ?? null;
        const nextOut = prev?.checkOutAt ?? null;
        const evType = prev ? 'CORRECTION' : nextStatus === 'ABSENT' ? 'MARK_ABSENT' : nextStatus === 'EXCUSED' ? 'MARK_EXCUSED' : 'CORRECTION';
        const evSource = prev ? 'CORRECTION' : 'MANUAL_ID';
        await tx.attendanceEvent.create({
          data: { idempotencyKey: idem, sessionId, studentId: sid, type: evType, source: evSource, recordedById: auth.userId, deviceTime: nextIn ?? now, reason },
        });
        await tx.attendanceSummary.upsert({
          where: { sessionId_studentId: { sessionId, studentId: sid } },
          create: { sessionId, studentId: sid, status: nextStatus as never, checkInAt: nextIn, checkOutAt: nextOut },
          update: { status: nextStatus as never, checkInAt: nextIn, checkOutAt: nextOut },
        });
        await audit(tx, auth, prev ? 'attendance.corrected' : 'attendance.manual_marked', 'AttendanceSummary', `${sessionId}:${sid}`, {
          from: prev?.status ?? null, to: nextStatus, prevCheckInAt: prev?.checkInAt ?? null, checkInAt: nextIn,
          prevCheckOutAt: prev?.checkOutAt ?? null, checkOutAt: nextOut, source: evSource, reason,
        });
        const res: ManualMarkResult = {
          studentId: sid, action: 'MARK_STATUS', outcome: prev ? 'CORRECTED' : 'RECORDED', attendanceStatus: nextStatus,
          origin, source: evSource, eventType: evType, checkInAt: nextIn?.toISOString() ?? null,
          checkOutAt: nextOut?.toISOString() ?? null, reason,
        };
        results.push(res);
        // A class status has no physical arrival or departure event.
      }

      if (body.finalizeAfterSave) {
        const absentKeys = await this.finalizeSession(tx, session);
        await audit(tx, auth, 'attendance.session_closed', 'ClassSession', sessionId);
        // Absence keys are already stable per session/student; they are queued by finalizeSession.
        void absentKeys;
      }
      return {
        updated: results.filter((r) => r.outcome !== 'DUPLICATE').length,
        finalized: !!body.finalizeAfterSave,
      };
    });

    for (const [key, res] of pendingNotifications) res.notification = await this.notifyOutboxKey(key);
    return { ...saved, results };
  }

  async sessionRoster(auth: AuthContext, sessionId: string) {
    const session = await this.access.assertAttendanceSession(auth, sessionId, 'attendance.read');
    const [enrolled, summaries, events, sessionInfo] = await Promise.all([
      this.db.enrollment.findMany({
        where: markableEnrollment(session),
        select: { student: { select: { id: true, studentNo: true, fullNameEn: true, fullNameSi: true, preferredName: true, photoKey: true, photo: { select: { studentId: true } } } } },
        orderBy: { student: { fullNameEn: 'asc' } },
      }),
      this.db.attendanceSummary.findMany({ where: { sessionId } }),
      this.db.attendanceEvent.findMany({ where: { sessionId }, orderBy: { serverReceivedAt: 'asc' }, select: { studentId: true, type: true, source: true, deviceTime: true, serverReceivedAt: true, reason: true, recordedById: true } }),
      this.db.classSession.findUniqueOrThrow({
        where: { id: sessionId },
        select: {
          id: true, classId: true, startsAt: true, endsAt: true, status: true, kind: true, attendanceOpen: true, note: true,
          classroom: { select: { id: true, name: true } },
          class: { select: { id: true, code: true, nameEn: true, nameSi: true, branchId: true, mode: true, branch: { select: { id: true, name: true, nameSi: true } } } },
        },
      }),
    ]);

    const recorderIds = [...new Set(events.map((e) => e.recordedById).filter(Boolean))];
    const recorders = recorderIds.length
      ? await this.db.user.findMany({ where: { id: { in: recorderIds } }, select: { id: true, displayName: true } })
      : [];
    const recorderNames = new Map(recorders.map((u) => [u.id, u.displayName]));

    const summaryMap = new Map(summaries.map((s) => [s.studentId, s]));
    const eventsByStudent = new Map<string, typeof events>();
    for (const ev of events) {
      const list = eventsByStudent.get(ev.studentId) ?? [];
      list.push(ev);
      eventsByStudent.set(ev.studentId, list);
    }

    const counts = { enrolled: enrolled.length, present: 0, late: 0, absent: 0, excused: 0, notMarked: 0, qr: 0, manual: 0 };
    const data = enrolled.map(({ student }) => {
      const att = summaryMap.get(student.id) ?? null;
      const stEvents = eventsByStudent.get(student.id) ?? [];
      const src = deriveAttendanceSource(stEvents);
      const last = stEvents.at(-1) ?? null;
      const hasPhoto = Boolean(student.photoKey || student.photo);
      const { photoKey, photo, ...studentInfo } = student;
      void photoKey; void photo;

      if (!att) counts.notMarked += 1;
      else if (att.status === 'LATE') counts.late += 1;
      else if (att.status === 'ABSENT') counts.absent += 1;
      else if (att.status === 'EXCUSED') counts.excused += 1;
      else if (ATTENDED_STATUSES.has(att.status)) counts.present += 1;
      if (src.source === 'QR') counts.qr += 1;
      else if (src.source === 'MANUAL' || src.source === 'MIXED') counts.manual += 1;

      return {
        ...studentInfo,
        hasPhoto,
        photoUrl: hasPhoto ? `/api/v1/attendance/sessions/${sessionId}/students/${student.id}/photo` : null,
        attendance: att,
        source: src.source,
        hasQrRecord: src.hasQrRecord,
        durationMinutes: durationMinutes(att?.checkInAt, att?.checkOutAt),
        lastEvent: last ? {
          type: last.type,
          source: last.source,
          deviceTime: last.deviceTime,
          serverReceivedAt: last.serverReceivedAt,
          reason: last.reason,
          recordedBy: recorderNames.get(last.recordedById) ?? null,
        } : null,
      };
    });

    return { data, meta: { session: sessionInfo, counts } };
  }

  /**
   * Roster for a class (optionally for an attendance date). A class is enough: students load from the
   * enrollment records even when no scheduled session exists. When exactly one session exists for the
   * class on that day, its records are merged (reuse that session); with several or none, the roster is
   * the enrollments with no attendance records.
   */
  async classRoster(auth: AuthContext, classId: string, date?: string) {
    await this.access.assertClass(auth, classId, 'attendance.read');
    const day = date ? colomboDayRange(date) : colomboDay(new Date());
    const sessions = await this.db.classSession.findMany({
      where: { classId, startsAt: { gte: day.from, lt: day.to }, status: { notIn: ['CANCELLED', 'RESCHEDULED'] } },
      select: { id: true },
    });
    if (sessions.length === 1) return this.sessionRoster(auth, sessions[0].id);
    const enrollments = await this.db.enrollment.findMany({
      where: {
        classId,
        status: 'ACTIVE',
        student: { deletedAt: null, status: 'ACTIVE' },
        enrolledAt: { lt: day.to },
        OR: [{ endedAt: null }, { endedAt: { gt: day.from } }],
      },
      select: { student: { select: { id: true, studentNo: true, fullNameEn: true, fullNameSi: true, preferredName: true, photoKey: true, photo: { select: { studentId: true } } } } },
      orderBy: { student: { fullNameEn: 'asc' } },
    });
    const data = enrollments.map(({ student }) => {
      const { photoKey, photo, ...studentInfo } = student;
      void photoKey;
      void photo;
      return {
        ...studentInfo,
        hasPhoto: false,
        photoUrl: null,
        attendance: null,
        source: null,
        hasQrRecord: false,
        durationMinutes: null,
        lastEvent: null,
      };
    });
    return { data, meta: { session: null, counts: { enrolled: data.length, present: 0, late: 0, absent: 0, excused: 0, notMarked: data.length, qr: 0, manual: 0 } } };
  }

  /**
   * The session attendance is saved on when the timetable has none for that day. Families are not told: the class is
   * already being held. Two people saving at the same moment get the same session.
   */
  async sessionForMarking(auth: AuthContext, classId: string, b: { date: string; startTime: string; endTime: string }) {
    const cls = await this.access.assertClass(auth, classId, 'attendance.scan');
    if (b.date > colomboDateStr(new Date())) throw Errors.badRequest('SESSION_IN_FUTURE');
    if (b.endTime <= b.startTime) throw Errors.badRequest('END_BEFORE_START');
    const day = colomboDayRange(b.date);
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM "Class" WHERE id = ${classId} FOR UPDATE`;
      const existing = await tx.classSession.findFirst({
        where: { classId, startsAt: { gte: day.from, lt: day.to }, status: { notIn: ['CANCELLED', 'RESCHEDULED'] } },
        orderBy: { startsAt: 'asc' }, select: { id: true },
      });
      if (existing) return { id: existing.id, created: false };
      const s = await tx.classSession.create({
        data: { classId, startsAt: localToUtc(b.date, b.startTime), endsAt: localToUtc(b.date, b.endTime), kind: 'EXTRA', status: 'READY', attendanceOpen: true },
      });
      await audit(tx, auth, 'session.created_for_attendance', 'ClassSession', s.id, b, cls.branchId);
      return { id: s.id, created: true };
    });
  }

  /** Student/parent view of a student's attendance history. */
  async studentHistory(auth: AuthContext, studentId: string, from?: Date, to?: Date) {
    await this.access.assertStudent(auth, studentId, 'view');
    const rows = await this.db.attendanceSummary.findMany({
      where: { studentId, session: { startsAt: { gte: from ?? new Date(Date.now() - 31 * 86_400_000), lte: to ?? new Date() } } },
      include: { session: { select: { startsAt: true, endsAt: true, class: { select: { nameEn: true, nameSi: true, code: true } } } } },
      orderBy: { session: { startsAt: 'desc' } },
    });
    const events = rows.length
      ? await this.db.attendanceEvent.findMany({
        where: { studentId, sessionId: { in: rows.map((r) => r.sessionId) } },
        select: { sessionId: true, type: true, source: true },
      })
      : [];
    const bySession = new Map<string, typeof events>();
    for (const ev of events) {
      const list = bySession.get(ev.sessionId) ?? [];
      list.push(ev);
      bySession.set(ev.sessionId, list);
    }
    return rows.map((r) => ({
      ...r,
      source: deriveAttendanceSource(bySession.get(r.sessionId) ?? []).source,
      durationMinutes: durationMinutes(r.checkInAt, r.checkOutAt),
    }));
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
    const [rows, total] = await Promise.all([
      this.db.attendanceSummary.findMany({ where, skip: (q.page - 1) * q.pageSize, take: q.pageSize, orderBy: [{ session: { startsAt: 'desc' } }, { student: { fullNameEn: 'asc' } }],
        select: { sessionId: true, studentId: true, status: true, checkInAt: true, checkOutAt: true, updatedAt: true,
          student: { select: { studentNo: true, fullNameEn: true, fullNameSi: true } },
          session: { select: { startsAt: true, class: { select: { id: true, code: true, nameEn: true, nameSi: true } } } } } }),
      this.db.attendanceSummary.count({ where }),
    ]);
    const events = rows.length
      ? await this.db.attendanceEvent.findMany({
        where: { OR: rows.map((r) => ({ sessionId: r.sessionId, studentId: r.studentId })) },
        select: { sessionId: true, studentId: true, type: true, source: true },
      })
      : [];
    const byPair = new Map<string, typeof events>();
    for (const ev of events) {
      const k = `${ev.sessionId}:${ev.studentId}`;
      const list = byPair.get(k) ?? [];
      list.push(ev);
      byPair.set(k, list);
    }
    const data = rows.map((r) => ({
      ...r,
      source: deriveAttendanceSource(byPair.get(`${r.sessionId}:${r.studentId}`) ?? []).source,
      durationMinutes: durationMinutes(r.checkInAt, r.checkOutAt),
    }));
    return { data, meta: { page: q.page, pageSize: q.pageSize, total } };
  }

  /** The correction trail (append-only CORRECTION events) with who made each change and why. */
  async corrections(auth: AuthContext, q: { page: number; pageSize: number; q?: string; from?: Date; to?: Date }) {
    // Manual first-time marks are deliberate staff decisions too, so include them alongside append-only corrections.
    const where: any = {
      type: { in: ['CORRECTION', 'MANUAL_CHECK_IN', 'MANUAL_CHECK_OUT', 'MARK_ABSENT', 'MARK_EXCUSED'] },
      session: { class: this.classScope(auth) },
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
    const audits = await this.db.auditLog.findMany({ where: { action: { in: ['attendance.corrected', 'attendance.manual_marked'] }, resourceId: { in: rows.map((r) => `${r.sessionId}:${r.studentId}`) } }, select: { resourceId: true, changes: true, createdAt: true } });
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

  /** Comprehensive attendance reports (daily, monthly, class, student, late, absence, check-in/out) deduplicated via AttendanceSummary. */
  async reportsSummary(auth: AuthContext, q: { from: Date; to: Date; branchId?: string; classId?: string; studentId?: string }) {
    const fromDay = colomboDay(q.from).from;
    const toDay = colomboDay(q.to).to;
    const classWhere = {
      ...this.classScope(auth),
      ...(q.branchId ? { branchId: q.branchId } : {}),
      ...(q.classId ? { id: q.classId } : {}),
    };
    const rows = await this.db.attendanceSummary.findMany({
      where: {
        ...(q.studentId ? { studentId: q.studentId } : {}),
        session: { startsAt: { gte: fromDay, lt: toDay }, status: { notIn: ['CANCELLED', 'RESCHEDULED'] }, class: classWhere },
      },
      select: {
        sessionId: true, studentId: true, status: true, checkInAt: true, checkOutAt: true, updatedAt: true,
        student: { select: { id: true, studentNo: true, fullNameEn: true, fullNameSi: true } },
        session: {
          select: {
            id: true, startsAt: true, endsAt: true,
            class: { select: { id: true, code: true, nameEn: true, nameSi: true, branchId: true, branch: { select: { id: true, name: true, nameSi: true } } } },
          },
        },
      },
      orderBy: [{ session: { startsAt: 'desc' } }, { student: { fullNameEn: 'asc' } }],
      take: 5000,
    });

    const sessionIds = [...new Set(rows.map((r) => r.sessionId))];
    const events = sessionIds.length
      ? await this.db.attendanceEvent.findMany({
        where: { sessionId: { in: sessionIds }, ...(q.studentId ? { studentId: q.studentId } : {}) },
        select: { sessionId: true, studentId: true, type: true, source: true },
      })
      : [];
    const byPair = new Map<string, typeof events>();
    for (const ev of events) {
      const k = `${ev.sessionId}:${ev.studentId}`;
      const list = byPair.get(k) ?? [];
      list.push(ev);
      byPair.set(k, list);
    }

    const totals = {
      totalRecords: rows.length,
      attended: 0,
      present: 0,
      late: 0,
      absent: 0,
      excused: 0,
      earlyDeparture: 0,
      missingCheckout: 0,
      qrMarked: 0,
      manualMarked: 0,
      mixedMarked: 0,
      percentage: null as number | null,
      avgDurationMinutes: null as number | null,
    };
    let durationSum = 0;
    let durationCount = 0;

    const dailyMap = new Map<string, { date: string; total: number; attended: number; present: number; late: number; absent: number; excused: number; qr: number; manual: number }>();
    const monthlyMap = new Map<string, { month: string; total: number; attended: number; present: number; late: number; absent: number; excused: number; qr: number; manual: number }>();
    const classMap = new Map<string, { classId: string; code: string; nameEn: string; nameSi: string | null; total: number; attended: number; late: number; absent: number; excused: number; qr: number; manual: number }>();
    const studentMap = new Map<string, { studentId: string; studentNo: string | null; fullNameEn: string; fullNameSi: string | null; total: number; attended: number; late: number; absent: number; excused: number; qr: number; manual: number; lastCheckInAt: Date | null }>();

    const lateArrivals: any[] = [];
    const absences: any[] = [];
    const checkInOuts: any[] = [];

    for (const r of rows) {
      const src = deriveAttendanceSource(byPair.get(`${r.sessionId}:${r.studentId}`) ?? []).source;
      const dur = durationMinutes(r.checkInAt, r.checkOutAt);
      const isAttended = ATTENDED_STATUSES.has(r.status);
      const isLateStatus = r.status === 'LATE';
      const isAbsent = r.status === 'ABSENT';
      const isExcused = r.status === 'EXCUSED';

      if (isAttended) totals.attended += 1;
      if (['PRESENT', 'CHECKED_IN', 'CHECKED_OUT'].includes(r.status)) totals.present += 1;
      if (isLateStatus) totals.late += 1;
      if (isAbsent) totals.absent += 1;
      if (isExcused) totals.excused += 1;
      if (r.status === 'EARLY_DEPARTURE') totals.earlyDeparture += 1;
      if (r.status === 'MISSING_CHECKOUT') totals.missingCheckout += 1;
      if (src === 'QR') totals.qrMarked += 1;
      else if (src === 'MANUAL') totals.manualMarked += 1;
      else if (src === 'MIXED') { totals.mixedMarked += 1; totals.manualMarked += 1; }
      if (dur != null) { durationSum += dur; durationCount += 1; }

      const dayKey = colomboDateStr(r.session.startsAt);
      const dRow = dailyMap.get(dayKey) ?? { date: dayKey, total: 0, attended: 0, present: 0, late: 0, absent: 0, excused: 0, qr: 0, manual: 0 };
      dRow.total += 1;
      if (isAttended) dRow.attended += 1;
      if (['PRESENT', 'CHECKED_IN', 'CHECKED_OUT'].includes(r.status)) dRow.present += 1;
      if (isLateStatus) dRow.late += 1;
      if (isAbsent) dRow.absent += 1;
      if (isExcused) dRow.excused += 1;
      if (src === 'QR') dRow.qr += 1;
      else if (src === 'MANUAL' || src === 'MIXED') dRow.manual += 1;
      dailyMap.set(dayKey, dRow);

      const monthKey = dayKey.slice(0, 7);
      const mRow = monthlyMap.get(monthKey) ?? { month: monthKey, total: 0, attended: 0, present: 0, late: 0, absent: 0, excused: 0, qr: 0, manual: 0 };
      mRow.total += 1;
      if (isAttended) mRow.attended += 1;
      if (['PRESENT', 'CHECKED_IN', 'CHECKED_OUT'].includes(r.status)) mRow.present += 1;
      if (isLateStatus) mRow.late += 1;
      if (isAbsent) mRow.absent += 1;
      if (isExcused) mRow.excused += 1;
      if (src === 'QR') mRow.qr += 1;
      else if (src === 'MANUAL' || src === 'MIXED') mRow.manual += 1;
      monthlyMap.set(monthKey, mRow);

      const c = r.session.class;
      const cRow = classMap.get(c.id) ?? { classId: c.id, code: c.code, nameEn: c.nameEn, nameSi: c.nameSi, total: 0, attended: 0, late: 0, absent: 0, excused: 0, qr: 0, manual: 0 };
      cRow.total += 1;
      if (isAttended) cRow.attended += 1;
      if (isLateStatus) cRow.late += 1;
      if (isAbsent) cRow.absent += 1;
      if (isExcused) cRow.excused += 1;
      if (src === 'QR') cRow.qr += 1;
      else if (src === 'MANUAL' || src === 'MIXED') cRow.manual += 1;
      classMap.set(c.id, cRow);

      const s = r.student;
      const sRow = studentMap.get(s.id) ?? { studentId: s.id, studentNo: s.studentNo, fullNameEn: s.fullNameEn, fullNameSi: s.fullNameSi, total: 0, attended: 0, late: 0, absent: 0, excused: 0, qr: 0, manual: 0, lastCheckInAt: null };
      sRow.total += 1;
      if (isAttended) sRow.attended += 1;
      if (isLateStatus) sRow.late += 1;
      if (isAbsent) sRow.absent += 1;
      if (isExcused) sRow.excused += 1;
      if (src === 'QR') sRow.qr += 1;
      else if (src === 'MANUAL' || src === 'MIXED') sRow.manual += 1;
      if (r.checkInAt && (!sRow.lastCheckInAt || r.checkInAt > sRow.lastCheckInAt)) sRow.lastCheckInAt = r.checkInAt;
      studentMap.set(s.id, sRow);

      const item = {
        sessionId: r.sessionId,
        studentId: r.studentId,
        student: r.student,
        class: { id: c.id, code: c.code, nameEn: c.nameEn, nameSi: c.nameSi },
        startsAt: r.session.startsAt,
        status: r.status,
        checkInAt: r.checkInAt,
        checkOutAt: r.checkOutAt,
        durationMinutes: dur,
        source: src,
      };
      if (isLateStatus && lateArrivals.length < 300) lateArrivals.push(item);
      if (isAbsent && absences.length < 300) absences.push(item);
      if ((r.checkInAt || r.checkOutAt) && checkInOuts.length < 500) checkInOuts.push(item);
    }

    const pct = (a: number, tot: number) => (tot > 0 ? Math.round((a / tot) * 100) : null);
    totals.percentage = pct(totals.attended, totals.totalRecords);
    totals.avgDurationMinutes = durationCount > 0 ? Math.round(durationSum / durationCount) : null;

    return {
      totals,
      daily: [...dailyMap.values()].map((d) => ({ ...d, percentage: pct(d.attended, d.total) })).sort((a, b) => b.date.localeCompare(a.date)),
      monthly: [...monthlyMap.values()].map((m) => ({ ...m, percentage: pct(m.attended, m.total) })).sort((a, b) => b.month.localeCompare(a.month)),
      byClass: [...classMap.values()].map((c) => ({ ...c, percentage: pct(c.attended, c.total) })).sort((a, b) => a.code.localeCompare(b.code)),
      byStudent: [...studentMap.values()].map((s) => ({ ...s, percentage: pct(s.attended, s.total) })).sort((a, b) => a.fullNameEn.localeCompare(b.fullNameEn)),
      lateArrivals,
      absences,
      checkInOuts,
    };
  }

  /** Per-student attendance report for a class over a date range. */
  async classReport(auth: AuthContext, classId: string, from: Date, to: Date) {
    await this.access.assertClass(auth, classId, 'attendance.read');
    const sessions = await this.db.classSession.findMany({ where: { classId, startsAt: { gte: from, lte: to }, status: { notIn: ['CANCELLED', 'RESCHEDULED'] } }, select: { id: true, startsAt: true }, orderBy: { startsAt: 'asc' } });
    const sessionIds = sessions.map((s) => s.id);
    const [rows, events, students] = await Promise.all([
      sessionIds.length ? this.db.attendanceSummary.findMany({ where: { sessionId: { in: sessionIds } }, select: { sessionId: true, studentId: true, status: true, checkInAt: true, checkOutAt: true } }) : [],
      sessionIds.length ? this.db.attendanceEvent.findMany({ where: { sessionId: { in: sessionIds } }, select: { sessionId: true, studentId: true, type: true, source: true } }) : [],
      this.db.enrollment.findMany({ where: { classId, status: { in: ['ACTIVE', 'COMPLETED'] } }, select: { student: { select: { id: true, studentNo: true, fullNameEn: true, fullNameSi: true } } } }),
    ]);
    const byPair = new Map<string, typeof events>();
    for (const ev of events) {
      const k = `${ev.sessionId}:${ev.studentId}`;
      const list = byPair.get(k) ?? [];
      list.push(ev);
      byPair.set(k, list);
    }
    return {
      sessions,
      students: students.map(({ student }) => {
        const mine = rows.filter((r) => r.studentId === student.id);
        const present = mine.filter((r) => ATTENDED_STATUSES.has(r.status)).length;
        const sources = mine.map((r) => deriveAttendanceSource(byPair.get(`${r.sessionId}:${r.studentId}`) ?? []).source);
        return {
          ...student,
          statuses: Object.fromEntries(mine.map((r) => [r.sessionId, r.status])),
          sources: Object.fromEntries(mine.map((r) => [r.sessionId, deriveAttendanceSource(byPair.get(`${r.sessionId}:${r.studentId}`) ?? []).source])),
          present,
          late: mine.filter((r) => r.status === 'LATE').length,
          absent: mine.filter((r) => r.status === 'ABSENT').length,
          excused: mine.filter((r) => r.status === 'EXCUSED').length,
          qrCount: sources.filter((s) => s === 'QR').length,
          manualCount: sources.filter((s) => s === 'MANUAL' || s === 'MIXED').length,
          percentage: sessions.length ? Math.round((present / sessions.length) * 100) : null,
        };
      }),
    };
  }
}
