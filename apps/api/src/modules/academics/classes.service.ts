import { Injectable } from '@nestjs/common';
import { sendCriticalSoon } from '../../common/dispatch';
import type { Prisma } from '@skh/database';
import { PrismaService, AuthContext, Errors, audit, emit, branchFilter, narrowBranch, assertBranch, randomToken, sha256 } from '../../common/core';
import { AccessService } from '../../common/access.service';
import { colomboDate, occurrences, weeklyRulesClash, localToUtc } from './timetable.logic';

export interface ClassInput {
  code: string; nameEn: string; nameSi?: string | null; branchId: string; subjectId: string; gradeId?: string | null; academicYearId?: string | null;
  mode: 'PHYSICAL' | 'ONLINE' | 'HYBRID'; capacity: number; monthlyFee: number; medium: 'SINHALA' | 'ENGLISH' | 'TAMIL';
  isActive?: boolean; isPublic?: boolean; descriptionEn?: string | null; descriptionSi?: string | null; teacherIds?: string[];
  startDate?: Date | null; durationMonths?: number | null;
}
export type SessionKindInput = 'REGULAR' | 'SPECIAL' | 'REVISION' | 'TRIAL' | 'EXTRA' | 'MAKEUP' | 'EXAM';
/** Colombo date range starting today, `days` long (inclusive). */
export const SessionHorizon = { next: (days: number): [string, string] => { const now = Date.now(); return [colomboDate(new Date(now)), colomboDate(new Date(now + days * 86_400_000))]; } };
const localToUtcEnd = (date: string) => localToUtc(date, '23:59');
export interface ScheduleInput { classroomId?: string | null; dayOfWeek: number; startTime: string; endTime: string; validFrom: Date; validUntil?: Date | null }

const isTeacher = (a: AuthContext) => a.role === 'TEACHER' || a.role === 'ASSISTANT_TEACHER';

@Injectable()
export class ClassesService {
  constructor(private db: PrismaService, private access: AccessService) {}

  // ── Classes ──
  async list(auth: AuthContext, q: { page: number; pageSize: number; q?: string; branchId?: string; subjectId?: string; gradeId?: string; mode?: string; mine?: boolean }) {
    const where: Prisma.ClassWhereInput = {
      ...narrowBranch(auth, q.branchId), ...(q.subjectId ? { subjectId: q.subjectId } : {}),
      ...(q.gradeId ? { gradeId: q.gradeId } : {}), ...(q.mode ? { mode: q.mode as never } : {}),
      ...(q.q ? { OR: [{ nameEn: { contains: q.q, mode: 'insensitive' } }, { code: { contains: q.q, mode: 'insensitive' } }, { nameSi: { contains: q.q } }] } : {}),
      ...(isTeacher(auth) || q.mine ? { teachers: { some: { teacherId: auth.teacherId ?? '-' } } } : {}),
    };
    const [data, total] = await Promise.all([
      this.db.class.findMany({
        where, orderBy: { code: 'asc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize,
        include: {
          subject: { select: { nameEn: true, nameSi: true } }, grade: { select: { nameEn: true, nameSi: true } }, branch: { select: { name: true } },
          teachers: { select: { isPrimary: true, teacher: { select: { id: true, fullName: true } } } },
          schedules: { select: { dayOfWeek: true, startTime: true, endTime: true, validUntil: true } },
          _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } },
        },
      }),
      this.db.class.count({ where }),
    ]);
    return { data: data.map(({ _count, ...c }) => ({ ...c, activeEnrollments: _count.enrollments, waitlisted: undefined })), meta: { page: q.page, pageSize: q.pageSize, total } };
  }

  async get(auth: AuthContext, id: string) {
    await this.access.assertClass(auth, id, 'classes.read');
    const c = await this.db.class.findUniqueOrThrow({
      where: { id },
      include: {
        subject: true, grade: true, branch: { select: { id: true, name: true, nameSi: true } }, academicYear: true,
        teachers: { include: { teacher: { select: { id: true, fullName: true, fullNameSi: true } } } },
        schedules: { include: { classroom: { select: { id: true, name: true } } }, orderBy: { dayOfWeek: 'asc' } },
      },
    });
    const [active, waitlisted] = await Promise.all([
      this.db.enrollment.count({ where: { classId: id, status: 'ACTIVE' } }),
      this.db.enrollment.count({ where: { classId: id, status: 'WAITLISTED' } }),
    ]);
    return { ...c, activeEnrollments: active, waitlisted };
  }

  async create(auth: AuthContext, input: ClassInput) {
    assertBranch(auth, input.branchId);
    const { teacherIds = [], ...data } = input;
    return this.db.$transaction(async (tx) => {
      const c = await tx.class.create({ data: { ...data, teachers: { create: teacherIds.map((teacherId, i) => ({ teacherId, isPrimary: i === 0 })) } } });
      await audit(tx, auth, 'class.created', 'Class', c.id, input, input.branchId);
      return c;
    });
  }

  async update(auth: AuthContext, id: string, input: Partial<ClassInput>) {
    const cls = await this.access.assertClass(auth, id, 'classes.manage');
    if (input.branchId) assertBranch(auth, input.branchId);
    const { teacherIds, ...data } = input;
    const today = new Date(`${colomboDate(new Date())}T00:00:00Z`);
    if (teacherIds) await this.assertTeachersFree(id, teacherIds.filter((x) => !cls.teachers.some((t) => t.teacherId === x)), today);
    if (input.branchId && input.branchId !== cls.branchId) {
      // A room belongs to one branch, so weekly times and coming sessions that use one must be changed first.
      const otherRoom = { classId: id, classroom: { branchId: { not: input.branchId } } };
      const slots = await this.db.schedule.count({ where: { ...otherRoom, OR: [{ validUntil: null }, { validUntil: { gte: today } }] } });
      const sessions = await this.db.classSession.count({ where: { ...otherRoom, startsAt: { gt: new Date() }, status: { in: ['SCHEDULED', 'READY'] } } });
      if (slots || sessions) throw Errors.conflict('CLASSROOM_OTHER_BRANCH');
    }
    return this.db.$transaction(async (tx) => {
      if (data.capacity !== undefined) {
        const active = await tx.enrollment.count({ where: { classId: id, status: 'ACTIVE' } });
        if (data.capacity < active) throw Errors.conflict('CAPACITY_BELOW_ENROLLED');
      }
      const before = await tx.class.findUniqueOrThrow({ where: { id }, select: { isActive: true } });
      const c = await tx.class.update({ where: { id }, data });
      // A class that is switched off leaves the timetable; the weekly times stay, so switching it on again brings the sessions back.
      const removed = before.isActive && data.isActive === false ? (await tx.classSession.deleteMany({ where: this.untouched({ classId: id, scheduleId: { not: null } }) })).count : 0;
      if (teacherIds) {
        await tx.classTeacher.deleteMany({ where: { classId: id } });
        await tx.classTeacher.createMany({ data: teacherIds.map((teacherId, i) => ({ classId: id, teacherId, isPrimary: i === 0 })) });
      }
      // Capacity raised: promote waitlisted students in order.
      if (data.capacity !== undefined) await this.promoteWaitlist(tx, id);
      await audit(tx, auth, 'class.updated', 'Class', id, removed ? { ...input, removedSessions: removed } : input, cls.branchId);
      return c;
    });
  }

  /** A teacher added to a class must not already teach another class at one of its weekly times. */
  private async assertTeachersFree(classId: string, added: string[], today: Date) {
    if (!added.length) return;
    const running = { OR: [{ validUntil: null }, { validUntil: { gte: today } }] };
    const mine = await this.db.schedule.findMany({ where: { classId, ...running } });
    const theirs = await this.db.schedule.findMany({ where: { classId: { not: classId }, class: { teachers: { some: { teacherId: { in: added } } } }, ...running }, include: { class: { select: { code: true } } } });
    const clashes = theirs.filter((s) => mine.some((m) => weeklyRulesClash(m, s)));
    if (clashes.length) throw Errors.badRequest('SCHEDULE_CONFLICT', clashes.map((c) => ({ type: 'TEACHER', classCode: c.class.code, scheduleId: c.id })));
  }

  async promoteWaitlist(tx: Prisma.TransactionClient, classId: string) {
    const cls = await tx.class.findUniqueOrThrow({ where: { id: classId } });
    let active = await tx.enrollment.count({ where: { classId, status: 'ACTIVE' } });
    const waiting = await tx.enrollment.findMany({ where: { classId, status: 'WAITLISTED', student: { status: 'ACTIVE' } }, orderBy: { enrolledAt: 'asc' } });
    for (const w of waiting) {
      if (active >= cls.capacity) break;
      await tx.enrollment.update({ where: { id: w.id }, data: { status: 'ACTIVE' } });
      await emit(tx, 'enrollment.confirmed', { studentId: w.studentId, classId, enrollmentId: w.id }, `enrollment.confirmed:${w.id}:promoted`);
      active++;
    }
  }

  async roster(auth: AuthContext, id: string) {
    await this.access.assertClass(auth, id, 'classes.read');
    return this.db.enrollment.findMany({
      where: { classId: id, status: { in: ['ACTIVE', 'WAITLISTED'] } }, orderBy: [{ status: 'asc' }, { enrolledAt: 'asc' }],
      select: { id: true, status: true, enrolledAt: true, student: { select: { id: true, studentNo: true, fullNameEn: true, fullNameSi: true, preferredName: true } } },
    });
  }

  /** Move a student between classes atomically. */
  async transfer(auth: AuthContext, studentId: string, fromClassId: string, toClassId: string) {
    await this.access.assertStudent(auth, studentId, 'manage');
    await this.access.assertClass(auth, fromClassId, 'enrollments.manage');
    await this.access.assertClass(auth, toClassId, 'enrollments.manage');
    return this.db.$transaction(async (tx) => {
      const from = await tx.enrollment.findUnique({ where: { studentId_classId: { studentId, classId: fromClassId } } });
      if (!from || from.status !== 'ACTIVE') throw Errors.conflict('NOT_ENROLLED');
      await tx.$executeRaw`SELECT id FROM "Class" WHERE id = ${toClassId} FOR UPDATE`;
      const to = await tx.class.findUniqueOrThrow({ where: { id: toClassId } });
      const active = await tx.enrollment.count({ where: { classId: toClassId, status: 'ACTIVE' } });
      if (active >= to.capacity) throw Errors.conflict('CLASS_FULL');
      await tx.enrollment.update({ where: { id: from.id }, data: { status: 'TRANSFERRED', endedAt: new Date() } });
      const e = await tx.enrollment.upsert({
        where: { studentId_classId: { studentId, classId: toClassId } },
        create: { studentId, classId: toClassId }, update: { status: 'ACTIVE', enrolledAt: new Date(), endedAt: null },
      });
      await this.promoteWaitlist(tx, fromClassId);
      await audit(tx, auth, 'enrollment.transferred', 'Enrollment', e.id, { fromClassId, toClassId });
      await emit(tx, 'enrollment.confirmed', { studentId, classId: toClassId, enrollmentId: e.id }, `enrollment.confirmed:${e.id}:${Date.now()}`);
      return e;
    });
  }

  // ── Schedules (recurring rules) ──
  async addSchedule(auth: AuthContext, classId: string, s: ScheduleInput, force = false, generate = true) {
    const cls = await this.access.assertClass(auth, classId, 'schedules.manage');
    const conflicts = await this.scheduleConflicts(classId, s);
    if (conflicts.length && !force) throw Errors.badRequest('SCHEDULE_CONFLICT', conflicts);
    if (conflicts.some((c) => c.type !== 'STUDENT')) throw Errors.badRequest('SCHEDULE_CONFLICT', conflicts); // only student clashes may be overridden
    const row = await this.db.schedule.create({ data: { classId, ...s } });
    await audit(this.db, auth, 'schedule.created', 'Schedule', row.id, s, cls.branchId);
    // Same horizon as the worker (21 days), so the class shows on the timetable at once.
    const generated = generate ? await this.generateSessions(classId, ...SessionHorizon.next(21), row.id) : null;
    return { schedule: row, warnings: conflicts, generated };
  }

  /**
   * Edit a weekly slot. `future`: 'update' replaces future untouched sessions of this slot with the new times;
   * 'keep' leaves already-generated sessions as they are (only later generation uses the new times).
   * Sessions that started, have attendance, or were changed by hand are never touched.
   */
  async updateSchedule(auth: AuthContext, scheduleId: string, s: ScheduleInput, future: 'update' | 'keep', force = false) {
    const cur = await this.db.schedule.findUnique({ where: { id: scheduleId } });
    if (!cur) throw Errors.notFound();
    const cls = await this.access.assertClass(auth, cur.classId, 'schedules.manage');
    const conflicts = await this.scheduleConflicts(cur.classId, s, scheduleId);
    if (conflicts.some((c) => c.type !== 'STUDENT') || (conflicts.length && !force)) throw Errors.badRequest('SCHEDULE_CONFLICT', conflicts);
    let removed = 0, keptWithMeeting = 0;
    const row = await this.db.$transaction(async (tx) => {
      const u = await tx.schedule.update({ where: { id: scheduleId }, data: s });
      if (future === 'update') {
        removed = (await tx.classSession.deleteMany({ where: this.untouchedFuture(scheduleId) })).count;
        // A session with an online meeting keeps its old time: families may already hold the link. Staff are told to move it.
        keptWithMeeting = await tx.classSession.count({ where: { scheduleId, startsAt: { gt: new Date() }, status: 'SCHEDULED', zoomMeeting: { isNot: null } } });
      }
      await audit(tx, auth, 'schedule.updated', 'Schedule', scheduleId, { before: cur, after: s, future, removed, keptWithMeeting }, cls.branchId);
      return u;
    });
    const generated = future === 'update' ? await this.generateSessions(cur.classId, ...SessionHorizon.next(21), scheduleId) : null;
    return { schedule: row, warnings: conflicts, removed, keptWithMeeting, generated };
  }

  /** Future sessions of a slot that nobody has touched: not started, still SCHEDULED, no attendance, no Zoom meeting. */
  private untouchedFuture(scheduleId: string) { return this.untouched({ scheduleId }); }
  private untouched(of: Prisma.ClassSessionWhereInput): Prisma.ClassSessionWhereInput {
    return { ...of, startsAt: { gt: new Date() }, status: 'SCHEDULED', attendanceOpen: false, attendanceEvents: { none: {} }, zoomMeeting: null };
  }

  /** Classroom and teacher clashes block; student clashes (enrolled in another class at the same time) warn. */
  async scheduleConflicts(classId: string, s: ScheduleInput, ignoreScheduleId?: string) {
    const rule = { ...s, validUntil: s.validUntil ?? null };
    const teacherIds = (await this.db.classTeacher.findMany({ where: { classId }, select: { teacherId: true } })).map((t) => t.teacherId);
    const candidates = await this.db.schedule.findMany({
      where: {
        dayOfWeek: s.dayOfWeek, NOT: ignoreScheduleId ? { id: ignoreScheduleId } : undefined,
        OR: [
          ...(s.classroomId ? [{ classroomId: s.classroomId }] : []),
          { class: { teachers: { some: { teacherId: { in: teacherIds } } } } },
          { class: { enrollments: { some: { status: 'ACTIVE', student: { enrollments: { some: { classId, status: 'ACTIVE' } } } } } } },
        ],
      },
      include: { class: { select: { id: true, code: true, teachers: { select: { teacherId: true } } } } },
    });
    const out: { type: 'CLASSROOM' | 'TEACHER' | 'STUDENT'; classCode: string; scheduleId: string }[] = [];
    for (const c of candidates) {
      if (c.classId === classId && !ignoreScheduleId) { if (weeklyRulesClash(rule, c)) out.push({ type: 'CLASSROOM', classCode: c.class.code, scheduleId: c.id }); continue; }
      if (!weeklyRulesClash(rule, c)) continue;
      if (s.classroomId && c.classroomId === s.classroomId) out.push({ type: 'CLASSROOM', classCode: c.class.code, scheduleId: c.id });
      else if (c.class.teachers.some((t) => teacherIds.includes(t.teacherId))) out.push({ type: 'TEACHER', classCode: c.class.code, scheduleId: c.id });
      else out.push({ type: 'STUDENT', classCode: c.class.code, scheduleId: c.id });
    }
    return out;
  }

  /**
   * End a weekly slot. The rule is kept (validUntil = today) so past sessions keep their link and history.
   * future: 'remove' deletes untouched future sessions (default, nobody is notified because nothing was announced),
   * 'keep' leaves generated sessions on the timetable, 'cancel' cancels them with a reason and notifies families.
   */
  async removeSchedule(auth: AuthContext, scheduleId: string, future: 'remove' | 'keep' | 'cancel' = 'remove', reason?: string) {
    const s = await this.db.schedule.findUnique({ where: { id: scheduleId } });
    if (!s) throw Errors.notFound();
    const cls = await this.access.assertClass(auth, s.classId, 'schedules.manage');
    if (future === 'cancel' && (!reason || reason.trim().length < 3)) throw Errors.badRequest('REASON_REQUIRED');
    // Last valid day = yesterday, so the hourly generator cannot re-create today's later session after it was removed.
    const yesterday = new Date(new Date(`${colomboDate(new Date())}T00:00:00Z`).getTime() - 86_400_000);
    let affected = 0;
    await this.db.$transaction(async (tx) => {
      await tx.schedule.update({ where: { id: scheduleId }, data: { validUntil: yesterday } });
      affected = await this.applyFuture(tx, scheduleId, future, reason);
      await audit(tx, auth, 'schedule.ended', 'Schedule', scheduleId, { future, affected, reason }, cls.branchId);
    });
    return { future, affected };
  }

  /** Shared by end and pause: what happens to the slot's not-yet-started sessions. */
  private async applyFuture(tx: any, scheduleId: string, future: 'remove' | 'keep' | 'cancel', reason?: string) {
    let affected = 0;
    if (future === 'remove') affected = (await tx.classSession.deleteMany({ where: this.untouchedFuture(scheduleId) })).count;
      if (future === 'cancel') {
        const rows = await tx.classSession.findMany({ where: { scheduleId, startsAt: { gt: new Date() }, status: { in: ['SCHEDULED', 'READY'] } }, select: { id: true } });
        for (const r of rows) {
          await tx.classSession.update({ where: { id: r.id }, data: { status: 'CANCELLED', cancelReason: reason!.trim(), attendanceOpen: false } });
          await emit(tx, 'class.cancelled', { sessionId: r.id }, `class.cancelled:${r.id}`);
        }
        affected = rows.length;
      }
    return affected;
  }

  /** Pause a weekly slot: no new sessions are generated until resumed; future sessions follow the explicit choice. */
  async pauseSchedule(auth: AuthContext, scheduleId: string, future: 'remove' | 'keep' | 'cancel', reason: string) {
    const s = await this.db.schedule.findUnique({ where: { id: scheduleId } });
    if (!s) throw Errors.notFound();
    const cls = await this.access.assertClass(auth, s.classId, 'schedules.manage');
    if (s.pausedAt) throw Errors.conflict('ALREADY_PAUSED');
    if (reason.trim().length < 3) throw Errors.badRequest('REASON_REQUIRED');
    let affected = 0;
    await this.db.$transaction(async (tx) => {
      await tx.schedule.update({ where: { id: scheduleId }, data: { pausedAt: new Date(), pauseReason: reason.trim() } });
      affected = await this.applyFuture(tx, scheduleId, future, reason);
      // 'cancel' already notifies per session; 'remove' takes announced sessions away, so families are told once.
      if (future === 'remove' && affected > 0) await emit(tx, 'schedule.paused', { scheduleId, reason: reason.trim() }, `schedule.paused:${scheduleId}:${Date.now()}`);
      await audit(tx, auth, 'schedule.paused', 'Schedule', scheduleId, { future, affected, reason }, cls.branchId);
    });
    return { future, affected };
  }

  /** Resume a paused slot and regenerate its next 21 days (idempotent; cancelled sessions stay cancelled). */
  async resumeSchedule(auth: AuthContext, scheduleId: string) {
    const s = await this.db.schedule.findUnique({ where: { id: scheduleId } });
    if (!s) throw Errors.notFound();
    const cls = await this.access.assertClass(auth, s.classId, 'schedules.manage');
    if (!s.pausedAt) throw Errors.conflict('NOT_PAUSED');
    await this.db.schedule.update({ where: { id: scheduleId }, data: { pausedAt: null, pauseReason: null } });
    const [from, to] = SessionHorizon.next(21);
    const res = await this.generateSessions(s.classId, from, to, scheduleId);
    await this.db.$transaction(async (tx) => {
      if (res.created > 0) await emit(tx, 'schedule.resumed', { scheduleId }, `schedule.resumed:${scheduleId}:${Date.now()}`);
      await audit(tx, auth, 'schedule.resumed', 'Schedule', scheduleId, { created: res.created }, cls.branchId);
    });
    return { created: res.created };
  }

  /** Create sessions from all of a class's weekly rules for a date range. Idempotent (unique scheduleId+startsAt). */
  async generateSessions(classId: string, fromDate: string, toDate: string, scheduleId?: string) {
    const cls = await this.db.class.findUniqueOrThrow({ where: { id: classId }, include: { schedules: { where: { pausedAt: null, ...(scheduleId ? { id: scheduleId } : {}) } } } });
    // A class that is switched off gets no sessions; the worker adds them after it is switched on again.
    if (!cls.isActive) return { created: 0, duplicates: 0, skippedHolidays: 0, schedules: cls.schedules.length, from: fromDate, to: toDate };
    const hol = await this.db.holiday.findMany({ where: { date: { gte: new Date(fromDate), lte: new Date(toDate) }, OR: [{ branchId: null }, { branchId: cls.branchId }] } });
    const holidays = new Set(hol.map((h) => h.date.toISOString().slice(0, 10)));
    let created = 0, duplicates = 0, skippedHolidays = 0;
    for (const s of cls.schedules) {
      const occ = occurrences(s, fromDate, toDate, holidays);
      skippedHolidays += occurrences(s, fromDate, toDate, new Set()).length - occ.length;
      // Idempotent: unique (scheduleId, startsAt) makes repeats and concurrent runs no-ops.
      const r = await this.db.classSession.createMany({
        data: occ.map((o) => ({ classId, scheduleId: s.id, classroomId: s.classroomId, startsAt: o.startsAt, endsAt: o.endsAt })),
        skipDuplicates: true,
      });
      created += r.count; duplicates += occ.length - r.count;
    }
    return { created, duplicates, skippedHolidays, schedules: cls.schedules.length, from: fromDate, to: toDate };
  }

  /**
   * Scheduling health of every class in scope: weekly slots still in effect and upcoming sessions (next 21 days).
   * Used to find classes missing from the timetable. Nothing is invented for classes without slots.
   */
  async schedulingStatus(auth: AuthContext) {
    const [from, to] = SessionHorizon.next(21);
    const today = new Date(`${from}T00:00:00Z`);
    const classes = await this.db.class.findMany({
      where: { ...branchFilter(auth), ...(isTeacher(auth) ? { teachers: { some: { teacherId: auth.teacherId ?? '-' } } } : {}) },
      select: {
        id: true, code: true, nameEn: true, nameSi: true, isActive: true, mode: true,
        schedules: { select: { id: true, validFrom: true, validUntil: true, pausedAt: true } },
        _count: { select: { sessions: { where: { startsAt: { gte: new Date(), lte: localToUtcEnd(to) }, status: { notIn: ['CANCELLED', 'RESCHEDULED'] } } } } },
      },
      orderBy: { code: 'asc' }, take: 1000,
    });
    return classes.map((c) => {
      const inEffect = c.schedules.filter((s) => !s.validUntil || s.validUntil >= today);
      const active = inEffect.filter((s) => !s.pausedAt);
      const state = !c.isActive ? 'INACTIVE' : !c.schedules.length ? 'NO_SCHEDULE' : !inEffect.length ? 'SCHEDULE_ENDED' : !active.length ? 'PAUSED' : c._count.sessions === 0 ? 'NO_SESSIONS' : 'OK';
      return { id: c.id, code: c.code, nameEn: c.nameEn, nameSi: c.nameSi, mode: c.mode, isActive: c.isActive, schedules: c.schedules.length, activeSchedules: active.length, pausedSchedules: inEffect.length - active.length, upcomingSessions: c._count.sessions, state };
    });
  }

  /** Bulk: generate the next 21 days for every active class in scope that has slots in effect. */
  async generateMissing(auth: AuthContext) {
    const rows = (await this.schedulingStatus(auth)).filter((c) => c.isActive && c.activeSchedules > 0);
    const [from, to] = SessionHorizon.next(21);
    let created = 0;
    for (const c of rows) created += (await this.generateSessions(c.id, from, to)).created;
    await audit(this.db, auth, 'sessions.generated_bulk', 'Class', undefined, { classes: rows.length, created, from, to });
    return { classes: rows.length, created, from, to };
  }

  async generateForClass(auth: AuthContext, classId: string, fromDate: string, toDate: string, scheduleId?: string) {
    await this.access.assertClass(auth, classId, 'schedules.manage');
    if (toDate < fromDate) throw Errors.badRequest('END_BEFORE_START');
    if ((new Date(toDate).getTime() - new Date(fromDate).getTime()) / 86_400_000 > 186) throw Errors.badRequest('RANGE_TOO_LARGE');
    if (scheduleId && !(await this.db.schedule.findFirst({ where: { id: scheduleId, classId } }))) throw Errors.notFound();
    const res = await this.generateSessions(classId, fromDate, toDate, scheduleId);
    await audit(this.db, auth, 'sessions.generated', 'Class', classId, res);
    return res;
  }

  // ── Sessions ──
  async sessions(auth: AuthContext, q: { from: Date; to: Date; classId?: string; branchId?: string; teacherId?: string; classroomId?: string }) {
    if ((q.to.getTime() - q.from.getTime()) / 86_400_000 > 62) throw Errors.badRequest('RANGE_TOO_LARGE');
    // A requested branch can only narrow the caller's scope, never widen it.
    const branchIds = q.branchId ? (auth.branchIds === null || auth.branchIds.includes(q.branchId) ? [q.branchId] : []) : auth.branchIds;
    const rows = await this.db.classSession.findMany({
      where: {
        startsAt: { gte: q.from, lte: q.to }, ...(q.classId ? { classId: q.classId } : {}), ...(q.classroomId ? { classroomId: q.classroomId } : {}),
        ...(q.teacherId ? { OR: [{ substituteTeacherId: q.teacherId }, { substituteTeacherId: null, class: { teachers: { some: { teacherId: q.teacherId } } } }] } : {}),
        class: {
          ...(branchIds ? { branchId: { in: branchIds } } : {}),
        },
        // Teachers see classes they teach and sessions they cover as a substitute.
        ...(isTeacher(auth) ? { AND: [{ OR: [{ class: { teachers: { some: { teacherId: auth.teacherId ?? '-' } } } }, { substituteTeacherId: auth.teacherId ?? '-' }] }] } : {}),
      },
      include: {
        class: { select: { id: true, code: true, nameEn: true, nameSi: true, mode: true, teachers: { select: { teacher: { select: { id: true, fullName: true } } } } } },
        classroom: { select: { name: true } }, zoomMeeting: { select: { status: true } },
      },
      orderBy: { startsAt: 'asc' }, take: 1000,
    });
    return this.withSubstitutes(rows);
  }

  /** Student / parent timetable: sessions of the student's active classes. Join links are not included here. */
  async studentTimetable(auth: AuthContext, studentId: string, from: Date, to: Date) {
    await this.access.assertStudent(auth, studentId, 'view');
    if ((to.getTime() - from.getTime()) / 86_400_000 > 62) throw Errors.badRequest('RANGE_TOO_LARGE');
    const rows = await this.db.classSession.findMany({
      where: { startsAt: { gte: from, lte: to }, class: { enrollments: { some: { studentId, status: 'ACTIVE' } } } },
      select: {
        id: true, startsAt: true, endsAt: true, status: true, kind: true, cancelReason: true, note: true, substituteTeacherId: true,
        class: { select: { id: true, code: true, nameEn: true, nameSi: true, mode: true, subject: { select: { nameEn: true, nameSi: true } } } },
        classroom: { select: { name: true } }, zoomMeeting: { select: { status: true } },
      },
      orderBy: { startsAt: 'asc' }, take: 500,
    });
    return this.withSubstitutes(rows);
  }

  /** Adds `substituteTeacher: { id, fullName }` (no relation in the schema, so names are looked up once per list). */
  private async withSubstitutes<T extends { substituteTeacherId: string | null }>(rows: T[]) {
    const ids = [...new Set(rows.map((r) => r.substituteTeacherId).filter((x): x is string => !!x))];
    const names = new Map(ids.length ? (await this.db.teacher.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } })).map((x) => [x.id, x] as const) : []);
    return rows.map((r) => ({ ...r, substituteTeacher: r.substituteTeacherId ? names.get(r.substituteTeacherId) ?? null : null }));
  }

  private async sessionClashes(classId: string, classroomId: string | null | undefined, startsAt: Date, endsAt: Date, ignoreId?: string, substituteTeacherId?: string | null) {
    const teacherIds = substituteTeacherId ? [substituteTeacherId] : (await this.db.classTeacher.findMany({ where: { classId }, select: { teacherId: true } })).map((t) => t.teacherId);
    const others = await this.db.classSession.findMany({
      where: {
        id: ignoreId ? { not: ignoreId } : undefined, status: { notIn: ['CANCELLED', 'RESCHEDULED'] }, startsAt: { lt: endsAt }, endsAt: { gt: startsAt },
        OR: [...(classroomId ? [{ classroomId }] : []), { class: { teachers: { some: { teacherId: { in: teacherIds } } } } }, { substituteTeacherId: { in: teacherIds } }],
      },
      select: { id: true, classroomId: true, class: { select: { code: true } } },
    });
    return others.map((o) => ({ type: classroomId && o.classroomId === classroomId ? 'CLASSROOM' : 'TEACHER', classCode: o.class.code, sessionId: o.id }));
  }

  /** One-off special, revision or trial class. */
  async createSession(auth: AuthContext, classId: string, s: { date: string; startTime: string; endTime: string; classroomId?: string | null; kind: SessionKindInput; note?: string | null; notify?: boolean }) {
    const cls = await this.access.assertClass(auth, classId, 'sessions.manage');
    const startsAt = localToUtc(s.date, s.startTime), endsAt = localToUtc(s.date, s.endTime);
    if (endsAt <= startsAt) throw Errors.badRequest('END_BEFORE_START');
    const clashes = await this.sessionClashes(classId, s.classroomId, startsAt, endsAt);
    if (clashes.length) throw Errors.badRequest('SCHEDULE_CONFLICT', clashes);
    // Earlier today is allowed (a class that already happened can still be recorded); earlier days are not.
    if (s.date < colomboDate(new Date())) throw Errors.badRequest('SESSION_IN_PAST');
    const row = await this.db.$transaction(async (tx) => {
      const r = await tx.classSession.create({ data: { classId, classroomId: s.classroomId, startsAt, endsAt, kind: s.kind, note: s.note ?? null } });
      // Families are told about one-off classes unless the administrator chose not to.
      if (s.notify !== false) await emit(tx, 'class.added', { sessionId: r.id }, `class.added:${r.id}`);
      await audit(tx, auth, 'session.created', 'ClassSession', r.id, s, cls.branchId);
      return r;
    });
    return row;
  }

  async cancelSession(auth: AuthContext, id: string, reason: string) {
    const s = await this.db.classSession.findUnique({ where: { id } });
    if (!s) throw Errors.notFound();
    const cls = await this.access.assertClass(auth, s.classId, 'sessions.manage');
    if (['CANCELLED', 'RESCHEDULED', 'COMPLETED'].includes(s.status)) throw Errors.conflict('SESSION_NOT_ACTIVE');
    await this.db.$transaction(async (tx) => {
      await tx.classSession.update({ where: { id }, data: { status: 'CANCELLED', cancelReason: reason, attendanceOpen: false } });
      await emit(tx, 'class.cancelled', { sessionId: id }, `class.cancelled:${id}`);
      await audit(tx, auth, 'session.cancelled', 'ClassSession', id, { reason }, cls.branchId);
    });
  }

  async rescheduleSession(auth: AuthContext, id: string, to: { date: string; startTime: string; endTime: string; classroomId?: string | null }, reason: string) {
    const s = await this.db.classSession.findUnique({ where: { id } });
    if (!s) throw Errors.notFound();
    const cls = await this.access.assertClass(auth, s.classId, 'sessions.manage');
    if (['CANCELLED', 'RESCHEDULED', 'COMPLETED', 'LIVE'].includes(s.status)) throw Errors.conflict('SESSION_NOT_ACTIVE');
    const startsAt = localToUtc(to.date, to.startTime), endsAt = localToUtc(to.date, to.endTime);
    if (endsAt <= startsAt) throw Errors.badRequest('END_BEFORE_START');
    const classroomId = to.classroomId === undefined ? s.classroomId : to.classroomId;
    const clashes = await this.sessionClashes(s.classId, classroomId, startsAt, endsAt, id, s.substituteTeacherId);
    if (clashes.length) throw Errors.badRequest('SCHEDULE_CONFLICT', clashes);
    return this.db.$transaction(async (tx) => {
      const n = await tx.classSession.create({ data: { classId: s.classId, classroomId, startsAt, endsAt, kind: s.kind, substituteTeacherId: s.substituteTeacherId } });
      await tx.classSession.update({ where: { id }, data: { status: 'RESCHEDULED', rescheduledToId: n.id, cancelReason: reason, attendanceOpen: false } });
      await emit(tx, 'class.rescheduled', { sessionId: id, newSessionId: n.id }, `class.rescheduled:${id}`);
      await audit(tx, auth, 'session.rescheduled', 'ClassSession', id, { to: n.id, reason }, cls.branchId);
      return n;
    });
  }

  async setSubstitute(auth: AuthContext, id: string, teacherId: string | null) {
    const s = await this.db.classSession.findUnique({ where: { id } });
    if (!s) throw Errors.notFound();
    const cls = await this.access.assertClass(auth, s.classId, 'sessions.manage');
    if (teacherId) {
      const clashes = (await this.sessionClashes(s.classId, null, s.startsAt, s.endsAt, id, teacherId)).filter((c) => c.type === 'TEACHER');
      if (clashes.length) throw Errors.badRequest('SCHEDULE_CONFLICT', clashes);
    }
    await this.db.classSession.update({ where: { id }, data: { substituteTeacherId: teacherId } });
    await audit(this.db, auth, 'session.substitute', 'ClassSession', id, { teacherId }, cls.branchId);
  }

  // ── Teachers ──
  async createTeacher(auth: AuthContext, t: { fullName: string; fullNameSi?: string | null; email?: string | null; phone?: string | null; bio?: string | null; bioSi?: string | null; qualifications?: string | null; subjects?: string | null; subjectsSi?: string | null; isPublic?: boolean; paymentModel?: string; paymentRate?: number | null; branchId?: string | null }) {
    if (!t.email && !t.phone) throw Errors.badRequest('CONTACT_REQUIRED');
    const token = randomToken();
    const created = await this.db.$transaction(async (tx) => {
      const role = await tx.role.findUniqueOrThrow({ where: { key: 'TEACHER' } });
      const user = await tx.user.create({ data: { displayName: t.fullName, email: t.email?.toLowerCase() || null, phone: t.phone || null, status: 'INVITED', locale: 'si', roles: { create: { roleId: role.id, branchId: t.branchId ?? null } } } });
      const teacher = await tx.teacher.create({
        data: { userId: user.id, fullName: t.fullName, fullNameSi: t.fullNameSi, bio: t.bio, bioSi: t.bioSi, qualifications: t.qualifications, subjects: t.subjects, subjectsSi: t.subjectsSi, isPublic: t.isPublic ?? false, paymentModel: (t.paymentModel ?? 'PER_CLASS') as never, paymentRate: t.paymentRate },
      });
      await tx.verificationToken.create({ data: { userId: user.id, purpose: 'INVITATION', tokenHash: sha256(token), target: t.phone ?? t.email, expiresAt: new Date(Date.now() + 7 * 86_400_000) } });
      await emit(tx, 'user.invited', { userId: user.id, token });
      await audit(tx, auth, 'teacher.created', 'Teacher', teacher.id, t);
      return teacher;
    });
    sendCriticalSoon(this.db, created.userId);
    return created;
  }

  listTeachers(auth: AuthContext, q: { q?: string }) {
    const canSeePay = auth.permissions.includes('finance.read');
    return this.db.teacher.findMany({
      where: q.q ? { OR: [{ fullName: { contains: q.q, mode: 'insensitive' } }, { fullNameSi: { contains: q.q } }] } : {},
      select: {
        id: true, fullName: true, fullNameSi: true, isPublic: true, bio: true, bioSi: true, qualifications: true, photoKey: true,
        ...(canSeePay ? { paymentModel: true, paymentRate: true } : {}),
        user: { select: { email: true, phone: true, status: true } },
        classTeachers: { select: { class: { select: { id: true, code: true, nameEn: true } } } },
      },
      orderBy: { fullName: 'asc' },
    });
  }

  async updateTeacher(auth: AuthContext, id: string, t: Record<string, unknown>) {
    const before = await this.db.teacher.findUnique({ where: { id } });
    if (!before) throw Errors.notFound();
    if (('paymentModel' in t || 'paymentRate' in t) && !auth.permissions.includes('finance.read')) throw Errors.forbidden();
    const row = await this.db.teacher.update({ where: { id }, data: t as never });
    await audit(this.db, auth, 'teacher.updated', 'Teacher', id, t);
    return row;
  }

  /** Teacher's own timetable. */
  async myTeaching(auth: AuthContext, from: Date, to: Date) {
    if (!auth.teacherId) throw Errors.forbidden();
    return this.db.classSession.findMany({
      where: { startsAt: { gte: from, lte: to }, OR: [{ class: { teachers: { some: { teacherId: auth.teacherId } } } }, { substituteTeacherId: auth.teacherId }] },
      include: { class: { select: { id: true, code: true, nameEn: true, nameSi: true, mode: true } }, classroom: { select: { name: true } } },
      orderBy: { startsAt: 'asc' },
    });
  }

  colomboToday() { return colomboDate(new Date()); }
}
