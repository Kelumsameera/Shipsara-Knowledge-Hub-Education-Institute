import { t } from '@skh/i18n';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@skh/database';
import { getSetting } from '../../common/settings';
import type { VisitScanInput, VisitManualInput, VisitCorrectionInput } from '@skh/validation';
import type { VisitScanResult, ScanResult } from '@skh/types';
import { PrismaService, AuthContext, Errors, audit, emit, assertBranch, Tx } from '../../common/core';
import { AccessService } from '../../common/access.service';
import { parseQr, verifyDigitalQr, qrKey } from '../attendance/attendance.logic';
import { colomboDay, colomboDateStr } from '../attendance/attendance.service';
import { dispatchNow } from '@skh/worker/dist/dispatch';
import type { Response } from 'express';
import { sendPrivateInline, sendPrivateInlineBytes, mimeOf } from '../../common/files';

const VISIT_INCLUDE = {
  student: { select: { studentNo: true, fullNameEn: true, fullNameSi: true, preferredName: true } },
  visitType: true,
  activities: { orderBy: { startedAt: 'asc' as const }, include: { visitType: true } },
  branch: { select: { id: true, name: true, nameSi: true } },
  checkInBy: { select: { displayName: true } },
  checkOutBy: { select: { displayName: true } },
};

const typeSummary = (t: { id: string; code: string; nameEn: string; nameSi: string } | null | undefined) =>
  t ? { id: t.id, code: t.code, nameEn: t.nameEn, nameSi: t.nameSi } : null;

const minutesBetween = (from: Date, to: Date) => Math.max(0, Math.round((to.getTime() - from.getTime()) / 60_000));

/** Visit types are keyed by stable codes; reports and the scanner use them directly. */
const arr = <T>(v: T[] | undefined) => v ?? [];

/**
 * Institute visits and presence.
 *
 * A visit is the physical presence of a student at the institute, independent of scheduled class attendance.
 * One visit can cover several purposes (segments), so changing activity never sends a departure message.
 * Only one ACTIVE visit per student is allowed (also enforced by a partial unique index).
 */
@Injectable()
export class VisitsService {
  constructor(
    private db: PrismaService,
    private access: AccessService,
  ) {}

  // ── Visit purposes ────────────────────────────────────

  async branches(auth: AuthContext) {
    return this.db.branch.findMany({
      where: auth.branchIds === null ? {} : { id: { in: auth.branchIds } },
      select: { id: true, name: true, nameSi: true },
      orderBy: { name: 'asc' },
    });
  }

  async templates() {
    const events = ['VISIT_ARRIVAL', 'VISIT_DEPARTURE', 'VISIT_EXTENDED'];
    const rows = await this.db.notificationTemplate.findMany({
      where: { event: { in: events }, channel: 'SMS', isActive: true },
    });
    return events.flatMap((event) =>
      (['si', 'en'] as const).map((locale) => ({
        event,
        locale,
        body:
          rows.find((r) => r.event === event && r.locale === locale)?.body ??
          t(locale, 'notifications.' + event, {
            studentName: '{{studentName}}',
            purpose: '{{purpose}}',
            time: '{{time}}',
          }),
      })),
    );
  }

  async saveTemplate(auth: AuthContext, input: { event: string; locale: 'si' | 'en'; body: string }) {
    const { event, locale, body } = input;
    const key = { event, locale, channel: 'SMS' as const };
    return this.db.$transaction(async (tx) => {
      const row = await tx.notificationTemplate.upsert({
        where: { event_channel_locale: key },
        create: { ...key, body },
        update: { body, isActive: true },
      });
      await audit(tx, auth, 'visits.template_updated', 'NotificationTemplate', row.id, key);
      return row;
    });
  }

  async listTypes(auth: AuthContext, includeInactive = false) {
    if (!auth.permissions.includes('visits.read') && !auth.permissions.includes('visits.scan'))
      throw Errors.forbidden();
    return this.db.visitType.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
    });
  }

  async createType(
    auth: AuthContext,
    body: {
      code: string;
      nameEn: string;
      nameSi: string;
      descriptionEn?: string;
      descriptionSi?: string;
      colour?: string;
      sortOrder: number;
      isActive: boolean;
    },
  ) {
    const created = await this.db.visitType.create({ data: { ...body, isSystem: false } }).catch((e) => {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw Errors.conflict('VISIT_TYPE_CODE_TAKEN');
      throw e;
    });
    await audit(this.db, auth, 'visits.type_created', 'VisitType', created.id, {
      code: created.code,
      nameEn: created.nameEn,
    });
    return created;
  }

  async updateType(
    auth: AuthContext,
    id: string,
    body: Partial<{
      nameEn: string;
      nameSi: string;
      descriptionEn: string | null;
      descriptionSi: string | null;
      colour: string | null;
      sortOrder: number;
      isActive: boolean;
    }>,
  ) {
    const current = await this.db.visitType.findUnique({ where: { id } });
    if (!current) throw Errors.notFound();
    // Codes are stable identifiers used by reports; only names, order and activity change.
    const updated = await this.db.visitType.update({ where: { id }, data: body });
    await audit(this.db, auth, 'visits.type_updated', 'VisitType', id, {
      from: {
        nameEn: current.nameEn,
        nameSi: current.nameSi,
        isActive: current.isActive,
        sortOrder: current.sortOrder,
      },
      to: body,
    });
    return updated;
  }

  // ── Student identification ────────────────────────────

  async search(auth: AuthContext, q: string) {
    return this.db.student.findMany({
      where: {
        status: 'ACTIVE',
        deletedAt: null,
        ...(auth.branchIds === null ? {} : { branchId: { in: auth.branchIds } }),
        OR: [
          { fullNameEn: { contains: q, mode: 'insensitive' } },
          { fullNameSi: { contains: q } },
          { studentNo: { contains: q, mode: 'insensitive' } },
        ],
      },
      select: { studentNo: true, fullNameEn: true, fullNameSi: true },
      take: 20,
      orderBy: { studentNo: 'asc' },
    });
  }

  private async lockStudent(tx: Tx, id: string, branchId: string, classroomId?: string | null) {
    const locked = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "Student" WHERE id = ${id} AND "branchId" = ${branchId} AND "deletedAt" IS NULL AND status = 'ACTIVE' FOR UPDATE`;
    if (!locked.length) throw Errors.conflict('STUDENT_NOT_ACTIVE');
    if (classroomId && !(await tx.classroom.count({ where: { id: classroomId, branchId } })))
      throw Errors.forbidden();
  }

  private async resolveStudent(ref: { qr?: string; studentNo?: string }) {
    if (ref.qr) {
      const p = parseQr(qrKey(), ref.qr, Math.floor(Date.now() / 1000), 15);
      if (p.kind === 'invalid') throw Errors.badRequest(p.reason);
      if (p.kind === 'student') {
        if (!/^[a-f0-9-]{36}$/i.test(p.studentId)) throw Errors.badRequest('INVALID_QR');
        const student = await this.db.student.findUnique({ where: { id: p.studentId } });
        // The signature is checked against that student's own card secret before the ID is trusted.
        const reason = student && verifyDigitalQr(qrKey(), p, student.qrSecret, Math.floor(Date.now() / 1000), 15);
        if (reason || !student) throw Errors.badRequest(reason ?? 'STUDENT_NOT_FOUND');
        return student;
      }
      return this.db.student.findUnique({ where: { qrSecret: p.qrSecret } });
    }
    if (!ref.studentNo) throw Errors.badRequest('STUDENT_REF_REQUIRED');
    return this.db.student.findUnique({ where: { studentNo: ref.studentNo.toUpperCase().trim() } });
  }

  /** Object-level boundary for student data. Parents/students only see their own; staff are branch-scoped. */
  private async assertVisitAccess(auth: AuthContext, studentId: string, tx?: Tx) {
    if (auth.role === 'PARENT' || auth.role === 'STUDENT')
      return this.access.assertStudent(auth, studentId, 'view');
    if (
      !auth.permissions.includes('visits.scan') &&
      !auth.permissions.includes('visits.read') &&
      !auth.permissions.includes('visits.manage')
    ) {
      throw Errors.forbidden();
    }
    const student = await (tx ?? this.db).student.findFirst({
      where: { id: studentId, deletedAt: null },
      select: { id: true, branchId: true },
    });
    if (!student) throw Errors.notFound('STUDENT_NOT_FOUND');
    assertBranch(auth, student.branchId);
    return student;
  }

  /** Identify a student and show current presence and today's visits. Records nothing. */
  async lookup(auth: AuthContext, ref: { qr?: string; studentNo?: string }) {
    if (!auth.permissions.includes('visits.scan') && !auth.permissions.includes('visits.read'))
      throw Errors.forbidden();
    const student = await this.resolveStudent(ref);
    if (!student || student.deletedAt) throw Errors.notFound('STUDENT_NOT_FOUND');
    await this.assertVisitAccess(auth, student.id);
    if (student.status !== 'ACTIVE') throw Errors.conflict('STUDENT_NOT_ACTIVE');

    const now = new Date();
    const { from, to } = colomboDay(now);
    const [active, todayVisits, visitTypes, photo] = await Promise.all([
      this.db.visit.findFirst({ where: { studentId: student.id, status: 'ACTIVE' }, include: VISIT_INCLUDE }),
      this.db.visit.findMany({
        where: { studentId: student.id, checkedInAt: { gte: from, lt: to } },
        include: VISIT_INCLUDE,
        orderBy: { checkedInAt: 'desc' },
        take: 20,
      }),
      this.db.visitType.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
      }),
      this.db.studentPhoto.findUnique({ where: { studentId: student.id }, select: { studentId: true } }),
    ]);

    // Today's sessions for the classes the student is enrolled in, shown only as context. They are never
    // treated as attendance and a visit never updates a class summary.
    const enrollments = await this.db.enrollment.findMany({
      where: { studentId: student.id, status: 'ACTIVE' },
      select: { class: { select: { id: true, code: true, nameEn: true, nameSi: true } } },
      take: 50,
    });
    const classes = [...new Map(enrollments.map((e) => [e.class.id, e.class])).values()];
    const sessions = classes.length
      ? await this.db.classSession.findMany({
          where: {
            classId: { in: classes.map((c) => c.id) },
            startsAt: { gte: from, lt: to },
            status: { notIn: ['CANCELLED', 'RESCHEDULED'] },
          },
          select: {
            id: true,
            classId: true,
            startsAt: true,
            endsAt: true,
            kind: true,
            classroom: { select: { name: true } },
            class: { select: { code: true, nameEn: true, nameSi: true } },
          },
          orderBy: { startsAt: 'asc' },
          take: 50,
        })
      : [];

    const hasPhoto = Boolean(student.photoKey || photo);
    return {
      student: {
        id: student.id,
        studentNo: student.studentNo,
        fullNameEn: student.fullNameEn,
        fullNameSi: student.fullNameSi,
        preferredName: student.preferredName,
        branchId: student.branchId,
        status: student.status,
        hasPhoto,
        photoUrl: hasPhoto ? `/api/v1/visits/students/${student.id}/photo` : null,
      },
      presence: active ? this.visitView(active) : null,
      todayVisits: todayVisits.map((v) => this.visitView(v)),
      visitTypes,
      classes,
      sessions,
    };
  }

  /** Scanner photo, authorised through the same object-level boundary as the lookup. */
  async studentPhoto(auth: AuthContext, studentId: string, res: Response) {
    await this.assertVisitAccess(auth, studentId);
    const s = await this.db.student.findFirst({
      where: { id: studentId, deletedAt: null, status: 'ACTIVE' },
      select: { photoKey: true, photo: { select: { data: true, mimeType: true } } },
    });
    if (!s || (!s.photo && !s.photoKey)) throw Errors.notFound();
    if (s.photo) return sendPrivateInlineBytes(res, s.photo.data, 'student-photo', s.photo.mimeType);
    const ext = s.photoKey!.split('.').pop()!.toLowerCase();
    return sendPrivateInline(res, s.photoKey!.replace(/\.\w+$/, ''), `student-photo.${ext}`, mimeOf(`x.${ext}`));
  }

  // ── Check-in / check-out / purpose change (QR scanner) ──

  private sourceOf(qr?: string): 'QR_CARD' | 'QR_DIGITAL' | 'MANUAL_ID' {
    return qr ? (qr.startsWith('C1') ? 'QR_CARD' : 'QR_DIGITAL') : 'MANUAL_ID';
  }

  private async visitType(typeId: string | undefined, tx: PrismaService | Tx = this.db) {
    if (!typeId) {
      const fallback = await tx.visitType.findFirst({ where: { code: 'REGULAR_CLASS', isActive: true } });
      if (!fallback) throw Errors.badRequest('VISIT_TYPE_REQUIRED');
      return fallback;
    }
    const t = await tx.visitType.findUnique({ where: { id: typeId } });
    if (!t || !t.isActive) throw Errors.badRequest('VISIT_TYPE_INVALID');
    return t;
  }

  private async settings() {
    return getSetting(this.db, 'settings.visits');
  }

  async scan(auth: AuthContext, input: VisitScanInput | VisitManualInput): Promise<VisitScanResult> {
    if (!auth.permissions.includes('visits.scan')) throw Errors.forbidden();
    const student =
      'qr' in input
        ? await this.resolveStudent(input)
        : await this.db.student.findUnique({ where: { id: input.studentId } });
    if (!student || student.deletedAt) throw Errors.notFound('STUDENT_NOT_FOUND');
    if (student.status !== 'ACTIVE') throw Errors.conflict('STUDENT_NOT_ACTIVE');
    await this.assertVisitAccess(auth, student.id);
    const reason = 'reason' in input ? input.reason : undefined;
    const idem = `visit:${input.idempotencyKey}`;
    // An authorised replay returns the original outcome without creating a second event or message.
    const prior = await this.db.visitEvent.findUnique({
      where: { idempotencyKey: idem },
      include: { visit: true, student: true, visitType: true },
    });
    if (prior) {
      await this.assertVisitAccess(auth, prior.studentId);
      if (prior.recordedById !== auth.userId || student.id !== prior.studentId)
        throw Errors.conflict('IDEMPOTENCY_KEY_REUSED');
      return {
        status: 'DUPLICATE',
        action:
          prior.type === 'CHECK_OUT'
            ? 'CHECK_OUT'
            : prior.type === 'ACTIVITY_CHANGED'
              ? 'CHANGE_TYPE'
              : 'CHECK_IN',
        studentId: prior.studentId,
        studentName: prior.student.preferredName ?? prior.student.fullNameEn,
        studentNo: prior.student.studentNo,
        visitId: prior.visitId,
        visitStatus: prior.visit.status,
        visitType: typeSummary(prior.visitType),
        at: prior.at.toISOString(),
        checkedInAt: prior.visit.checkedInAt.toISOString(),
        checkedOutAt: prior.visit.checkedOutAt?.toISOString() ?? null,
        durationMinutes: prior.visit.durationMinutes ?? null,
      };
    }

    const cfg = await this.settings();
    const source = this.sourceOf('qr' in input ? input.qr : undefined);
    const minStay = cfg.minimumStayMinutes;

    const saved = await this.db
      .$transaction(async (tx) => {
        await this.lockStudent(tx, student.id, student.branchId, input.classroomId);
        const now = new Date();
        const repeated = await tx.visitEvent.findUnique({
          where: { idempotencyKey: idem },
          include: { visit: { include: VISIT_INCLUDE } },
        });
        if (repeated) {
          if (repeated.recordedById !== auth.userId || repeated.studentId !== student.id)
            throw Errors.conflict('IDEMPOTENCY_KEY_REUSED');
          return { result: this.resultFor('DUPLICATE', input.action, repeated.visit, student), notifyKey: null };
        }
        const active = await tx.visit.findFirst({
          where: { studentId: student.id, status: 'ACTIVE' },
          include: VISIT_INCLUDE,
        });
        const action = input.action;

        // The visit is recorded at the branch the scan happens in when staff have a single working branch,
        // otherwise at the student's own branch. Staff can only act on students inside their scope (above).
        const branchId = auth.branchIds?.length === 1 ? auth.branchIds[0] : student.branchId;

        if (action === 'CHECK_IN') {
          if (active) {
            if (active.visitTypeId === input.visitTypeId || !input.visitTypeId) {
              return { result: this.resultFor('DUPLICATE', 'CHECK_IN', active, student), notifyKey: null };
            }
            throw Errors.conflict('VISIT_ALREADY_ACTIVE', { visitId: active.id });
          }
          const type = await this.visitType(input.visitTypeId, tx);
          const visit = await tx.visit.create({
            data: {
              studentId: student.id,
              branchId,
              visitTypeId: type.id,
              status: 'ACTIVE',
              checkedInAt: now,
              checkInSource: source,
              checkInById: auth.userId,
              classroomId: input.classroomId,
              location: input.location,
              note: input.note,
            },
            include: VISIT_INCLUDE,
          });
          await tx.visitActivity.create({
            data: {
              visitId: visit.id,
              visitTypeId: type.id,
              startedAt: now,
              staffId: auth.userId,
              note: input.note,
            },
          });
          await tx.visitEvent.create({
            data: {
              idempotencyKey: idem,
              visitId: visit.id,
              studentId: student.id,
              type: 'CHECK_IN',
              source,
              visitTypeId: type.id,
              at: now,
              recordedById: auth.userId,
              reason,
            },
          });
          await audit(tx, auth, 'visits.checked_in', 'Visit', visit.id, {
            reason,
            studentId: student.id,
            branchId,
            visitTypeId: type.id,
            at: now,
          });
          const notifyKey = `visit:${visit.id}:IN`;
          await emit(
            tx,
            'visit.arrival',
            {
              eventId: notifyKey,
              studentId: student.id,
              visitId: visit.id,
              at: now.toISOString(),
              purposeEn: type.nameEn,
              purposeSi: type.nameSi,
            },
            notifyKey,
          );
          return { result: this.resultFor('RECORDED', 'CHECK_IN', visit, student), notifyKey };
        }

        if (!active) throw Errors.conflict('NOT_CHECKED_IN');

        if (action === 'CHECK_OUT') {
          const elapsed = now.getTime() - active.checkedInAt.getTime();
          if (elapsed <= 0 || elapsed < minStay * 60_000) {
            const allowedAt = new Date(active.checkedInAt.getTime() + minStay * 60_000);
            return {
              result: {
                ...this.resultFor('TOO_SOON', 'CHECK_OUT', active, student),
                checkOutAllowedAt: allowedAt.toISOString(),
                minStayMinutes: minStay,
              },
              notifyKey: null,
            };
          }
          const duration = minutesBetween(active.checkedInAt, now);
          const visit = await tx.visit.update({
            where: { id: active.id },
            data: {
              status: 'CLOSED',
              checkedOutAt: now,
              durationMinutes: duration,
              checkOutSource: source,
              checkOutById: auth.userId,
            },
            include: VISIT_INCLUDE,
          });
          await tx.visitActivity.updateMany({
            where: { visitId: active.id, endedAt: null },
            data: { endedAt: now },
          });
          await tx.visitEvent.create({
            data: {
              idempotencyKey: idem,
              visitId: visit.id,
              studentId: student.id,
              type: 'CHECK_OUT',
              source,
              visitTypeId: active.visitTypeId,
              at: now,
              recordedById: auth.userId,
              reason,
            },
          });
          await audit(tx, auth, 'visits.checked_out', 'Visit', visit.id, {
            reason,
            studentId: student.id,
            durationMinutes: duration,
            at: now,
          });
          const notifyKey = `visit:${visit.id}:OUT`;
          await emit(
            tx,
            'visit.departure',
            {
              eventId: notifyKey,
              studentId: student.id,
              visitId: visit.id,
              at: now.toISOString(),
              purposeEn: visit.visitType.nameEn,
              purposeSi: visit.visitType.nameSi,
              durationMinutes: duration,
            },
            notifyKey,
          );
          return { result: this.resultFor('RECORDED', 'CHECK_OUT', visit, student), notifyKey };
        }

        if (active.visitTypeId === input.visitTypeId && (!input.location || active.location === input.location))
          return { result: this.resultFor('DUPLICATE', action, active, student), notifyKey: null };
        // CHANGE_TYPE: a new purpose segment starts, the visit stays open and no departure message is sent.
        const type = await this.visitType(input.visitTypeId, tx);
        await tx.visitActivity.updateMany({
          where: { visitId: active.id, endedAt: null },
          data: { endedAt: now },
        });
        await tx.visitActivity.create({
          data: {
            visitId: active.id,
            visitTypeId: type.id,
            startedAt: now,
            staffId: auth.userId,
            note: input.note,
          },
        });
        const visit = await tx.visit.update({
          where: { id: active.id },
          data: {
            visitTypeId: type.id,
            location: input.location ?? active.location,
            note: input.note ?? active.note,
          },
          include: VISIT_INCLUDE,
        });
        await tx.visitEvent.create({
          data: {
            idempotencyKey: idem,
            visitId: visit.id,
            studentId: student.id,
            type: 'ACTIVITY_CHANGED',
            source,
            visitTypeId: type.id,
            at: now,
            recordedById: auth.userId,
            reason,
          },
        });
        await audit(tx, auth, 'visits.activity_changed', 'Visit', visit.id, {
          reason,
          studentId: student.id,
          visitTypeId: type.id,
          at: now,
        });
        return { result: this.resultFor('CHANGED', 'CHANGE_TYPE', visit, student), notifyKey: null };
      })
      .catch(async (e) => {
        // Two scanners at once: the partial unique index keeps one ACTIVE visit and the second scan is a duplicate.
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          const active = await this.db.visit.findFirst({
            where: { studentId: student.id, status: 'ACTIVE' },
            include: VISIT_INCLUDE,
          });
          if (active) return { result: this.resultFor('DUPLICATE', 'CHECK_IN', active, student), notifyKey: null };
        }
        throw e;
      });

    if (saved.notifyKey) saved.result.notification = await this.notifyOutboxKey(saved.notifyKey);
    return saved.result;
  }

  private resultFor(
    status: VisitScanResult['status'],
    action: VisitScanResult['action'],
    visit: any,
    student: any,
  ): VisitScanResult {
    const at =
      action === 'CHECK_OUT' && visit.checkedOutAt
        ? visit.checkedOutAt
        : action === 'CHECK_IN'
          ? visit.checkedInAt
          : new Date();
    return {
      status,
      action,
      studentId: student.id,
      studentName: student.preferredName ?? student.fullNameEn,
      studentNo: student.studentNo,
      visitId: visit.id,
      visitStatus: visit.status,
      visitType: typeSummary(visit.visitType),
      at: at.toISOString(),
      checkedInAt: visit.checkedInAt.toISOString(),
      checkedOutAt: visit.checkedOutAt?.toISOString() ?? null,
      durationMinutes: visit.durationMinutes ?? null,
      hasPhoto: false,
    };
  }

  // ── Manual entry and administrative corrections ───────

  async manual(auth: AuthContext, input: VisitManualInput) {
    return this.scan(auth, input);
  }

  async correct(auth: AuthContext, visitId: string, input: VisitCorrectionInput) {
    const visit = await this.db.visit.findUnique({ where: { id: visitId }, include: VISIT_INCLUDE });
    if (!visit) throw Errors.notFound();
    await this.assertVisitAccess(auth, visit.studentId);
    if (!auth.permissions.includes('visits.manage')) throw Errors.forbidden();

    if (visit.status === 'CANCELLED') throw Errors.conflict('VISIT_CANCELLED');
    const nextIn = input.checkedInAt ?? visit.checkedInAt;
    const nextOut = input.checkedOutAt === undefined ? visit.checkedOutAt : input.checkedOutAt;
    if (nextOut && nextOut.getTime() <= nextIn.getTime()) throw Errors.badRequest('END_BEFORE_START');
    if (nextIn > new Date() || (nextOut && nextOut > new Date())) throw Errors.badRequest('INVALID_TIME');
    const status = nextOut ? 'CLOSED' : 'ACTIVE';
    const duration = nextOut ? minutesBetween(nextIn, nextOut) : null;

    const saved = await this.db.$transaction(async (tx) => {
      await this.lockStudent(tx, visit.studentId, visit.branchId, input.classroomId);
      const current = await tx.visit.findUniqueOrThrow({ where: { id: visitId } });
      if (current.updatedAt.getTime() !== visit.updatedAt.getTime()) throw Errors.conflict('VISIT_CHANGED');
      if (input.visitTypeId) await this.visitType(input.visitTypeId, tx);
      const overlaps = await tx.visit.count({
        where: {
          id: { not: visitId },
          studentId: visit.studentId,
          status: { not: 'CANCELLED' },
          ...(nextOut ? { checkedInAt: { lt: nextOut } } : {}),
          OR: [{ checkedOutAt: null }, { checkedOutAt: { gt: nextIn } }],
        },
      });
      if (overlaps) throw Errors.conflict('VISIT_OVERLAP');
      const first = visit.activities[0],
        last = visit.activities[visit.activities.length - 1];
      if (
        !first ||
        !last ||
        (first.endedAt && first.id !== last.id && first.endedAt < nextIn) ||
        (nextOut && first.id !== last.id && last.startedAt > nextOut)
      )
        throw Errors.conflict('INVALID_ACTIVITY_RANGE');
      await tx.visitActivity.update({ where: { id: first.id }, data: { startedAt: nextIn } });
      await tx.visitActivity.update({
        where: { id: last.id },
        data: { endedAt: nextOut, visitTypeId: input.visitTypeId },
      });
      const event = await tx.visitEvent.create({
        data: {
          idempotencyKey: `visit-correct:${visitId}:${Date.now()}`,
          visitId,
          studentId: visit.studentId,
          type: 'CORRECTION',
          source: 'CORRECTION',
          visitTypeId: input.visitTypeId ?? visit.visitTypeId,
          at: new Date(),
          recordedById: auth.userId,
          reason: input.reason,
        },
      });

      const v = await tx.visit.update({
        where: { id: visitId },
        data: {
          checkedInAt: nextIn,
          checkedOutAt: nextOut,
          durationMinutes: duration,
          status,
          ...(input.visitTypeId ? { visitTypeId: input.visitTypeId } : {}),
          ...(input.classroomId !== undefined ? { classroomId: input.classroomId } : {}),
          ...(input.location !== undefined ? { location: input.location } : {}),
          ...(input.note !== undefined ? { note: input.note } : {}),
        },
        include: VISIT_INCLUDE,
      });
      await audit(tx, auth, 'visits.corrected', 'Visit', visitId, {
        from: { checkedInAt: visit.checkedInAt, checkedOutAt: visit.checkedOutAt, visitTypeId: visit.visitTypeId },
        to: { checkedInAt: nextIn, checkedOutAt: nextOut, visitTypeId: input.visitTypeId ?? visit.visitTypeId },
        reason: input.reason,
        eventId: event.id,
      });
      if (
        nextOut &&
        !visit.checkedOutAt &&
        !(await tx.outboxEvent.count({ where: { dedupeKey: 'visit:' + visitId + ':OUT' } }))
      ) {
        const key = `visit:${visitId}:OUT`;
        await emit(
          tx,
          'visit.departure',
          {
            eventId: key,
            studentId: visit.studentId,
            visitId,
            at: nextOut.toISOString(),
            purposeEn: v.visitType.nameEn,
            purposeSi: v.visitType.nameSi,
            durationMinutes: duration,
          },
          key,
        );
        return { visit: v, notifyKey: key };
      }
      return { visit: v, notifyKey: null };
    });

    const base = this.visitView(saved.visit);
    return saved.notifyKey ? { ...base, notification: await this.notifyOutboxKey(saved.notifyKey) } : base;
  }

  /** Staff-confirmed cancellation of a visit. The row and its events are kept; nothing is deleted. */
  async cancel(auth: AuthContext, visitId: string, body: { reason: string; confirm: true }) {
    const visit = await this.db.visit.findUnique({ where: { id: visitId } });
    if (!visit) throw Errors.notFound();
    await this.assertVisitAccess(auth, visit.studentId);
    if (!auth.permissions.includes('visits.manage')) throw Errors.forbidden();
    if (visit.status === 'CANCELLED')
      return this.visitView(
        await this.db.visit.findUniqueOrThrow({ where: { id: visitId }, include: VISIT_INCLUDE }),
      );
    const now = new Date();
    const updated = await this.db.$transaction(async (tx) => {
      await this.lockStudent(tx, visit.studentId, visit.branchId);
      if (!(await tx.visit.count({ where: { id: visitId, updatedAt: visit.updatedAt } })))
        throw Errors.conflict('VISIT_CHANGED');
      await tx.visitActivity.updateMany({ where: { visitId, endedAt: null }, data: { endedAt: now } });
      const v = await tx.visit.update({
        where: { id: visitId },
        data: { status: 'CANCELLED', note: body.reason },
        include: VISIT_INCLUDE,
      });
      await tx.visitEvent.create({
        data: {
          idempotencyKey: `visit-cancel:${visitId}:${Date.now()}`,
          visitId,
          studentId: visit.studentId,
          type: 'CANCELLED',
          source: 'CORRECTION',
          visitTypeId: visit.visitTypeId,
          at: now,
          recordedById: auth.userId,
          reason: body.reason,
        },
      });
      await audit(tx, auth, 'visits.cancelled', 'Visit', visitId, { reason: body.reason, from: visit.status });
      return v;
    });
    return this.visitView(updated);
  }

  async closeMissing(auth: AuthContext, visitId: string, body: { reason: string; confirm: true }) {
    const row = await this.db.visit.findUnique({ where: { id: visitId } });
    if (!row || row.status !== 'ACTIVE') throw Errors.conflict('NOT_CHECKED_IN');
    return this.correct(auth, visitId, { ...body, checkedOutAt: new Date(), notifyParents: true });
  }

  private visitView(v: any) {
    return {
      id: v.id,
      studentId: v.studentId,
      branchId: v.branchId,
      status: v.status,
      checkedInAt: v.checkedInAt?.toISOString?.() ?? v.checkedInAt,
      checkedOutAt: v.checkedOutAt?.toISOString?.() ?? v.checkedOutAt ?? null,
      durationMinutes: v.durationMinutes ?? null,
      checkInSource: v.checkInSource,
      checkOutSource: v.checkOutSource ?? null,
      location: v.location ?? null,
      note: v.note ?? null,
      closedBySystem: !!v.closedBySystem,
      visitType: v.visitType ?? null,
      activities: arr(v.activities).map((a: any) => ({
        id: a.id,
        visitTypeId: a.visitTypeId,
        visitType: a.visitType ?? null,
        startedAt: a.startedAt?.toISOString?.() ?? a.startedAt,
        endedAt: a.endedAt?.toISOString?.() ?? a.endedAt ?? null,
        note: a.note ?? null,
        staffId: a.staffId ?? null,
      })),
      student: v.student
        ? {
            studentNo: v.student.studentNo,
            fullNameEn: v.student.fullNameEn,
            fullNameSi: v.student.fullNameSi,
            preferredName: v.student.preferredName,
          }
        : null,
      branch: v.branch ?? null,
      checkInBy: v.checkInBy ? { displayName: v.checkInBy.displayName } : null,
      checkOutBy: v.checkOutBy ? { displayName: v.checkOutBy.displayName } : null,
    };
  }

  /** Who is inside now, today's arrivals and departures, counts by purpose and closing-time alerts. */
  async live(auth: AuthContext, q: { branchId?: string } = {}) {
    if (!auth.permissions.includes('visits.read') && !auth.permissions.includes('visits.scan'))
      throw Errors.forbidden();
    const now = new Date();
    const { from, to } = colomboDay(now);
    const cfg = await this.settings();
    const branchWhere: Prisma.VisitWhereInput = q.branchId
      ? auth.branchIds === null || auth.branchIds.includes(q.branchId)
        ? { branchId: q.branchId }
        : { branchId: { in: [] } }
      : auth.branchIds === null
        ? {}
        : { branchId: { in: auth.branchIds } };

    const [inside, today, departures] = await Promise.all([
      this.db.visit.findMany({
        where: { status: 'ACTIVE', ...branchWhere },
        include: VISIT_INCLUDE,
        orderBy: { checkedInAt: 'asc' },
      }),
      this.db.visit.findMany({
        where: { checkedInAt: { gte: from, lt: to }, ...branchWhere },
        include: VISIT_INCLUDE,
        orderBy: { checkedInAt: 'desc' },
      }),
      this.db.visit.count({ where: { ...branchWhere, status: 'CLOSED', checkedOutAt: { gte: from, lt: to } } }),
    ]);

    const sms = await this.deliveryStatus([...inside, ...today].map((v) => v.id));

    // Closing hour on the current Colombo day; alerts start alertAfterMinutes later.
    const [y, m, d] = colomboDateStr(now).split('-').map(Number);
    const closingAt = new Date(Date.UTC(y, m - 1, d, cfg.closingHour, cfg.closingMinute) - 330 * 60_000);
    const alertAt = new Date(closingAt.getTime() + cfg.alertAfterMinutes * 60_000);
    const afterClosing = now >= alertAt;
    const missing = inside.filter(
      (v) =>
        now.getTime() >=
        colomboDay(v.checkedInAt).from.getTime() +
          (cfg.closingHour * 60 + cfg.closingMinute + cfg.alertAfterMinutes) * 60_000,
    );

    const byType = new Map<
      string,
      { visitTypeId: string; code: string; nameEn: string; nameSi: string; inside: number; today: number }
    >();
    const bucket = (t: any) => {
      const key = t?.id ?? 'unknown';
      const cur = byType.get(key) ?? {
        visitTypeId: key,
        code: t?.code ?? 'UNKNOWN',
        nameEn: t?.nameEn ?? 'Unknown',
        nameSi: t?.nameSi ?? t?.nameEn ?? 'Unknown',
        inside: 0,
        today: 0,
      };
      byType.set(key, cur);
      return cur;
    };
    for (const v of inside) bucket(v.visitType).inside += 1;
    for (const v of today)
      if (v.status !== 'CANCELLED')
        for (const type of new Map(v.activities.map((a) => [a.visitTypeId, a.visitType])).values())
          bucket(type).today += 1;

    const withSms = (v: any) => ({ ...this.visitView(v), sms: sms.get(v.id) ?? { status: 'NONE', channels: [] } });
    return {
      now: now.toISOString(),
      closingAt: closingAt.toISOString(),
      alertAt: alertAt.toISOString(),
      afterClosing,
      closingTime: `${String(cfg.closingHour).padStart(2, '0')}:${String(cfg.closingMinute).padStart(2, '0')}`,
      inside: inside.map(withSms),
      today: today.map(withSms),
      counts: {
        inside: inside.length,
        arrivals: today.filter((v) => v.status !== 'CANCELLED').length,
        departures,
        cancelled: today.filter((v) => v.status === 'CANCELLED').length,
        missingCheckOuts: missing.length,
        byType: [...byType.values()].filter((b) => b.inside || b.today).sort((a, b) => b.today - a.today),
      },
      missing: missing.map(withSms),
    };
  }

  /** Paginated visit history with filters, scoped server-side. */
  async records(
    auth: AuthContext,
    q: {
      page: number;
      pageSize: number;
      q?: string;
      status?: 'ACTIVE' | 'CLOSED' | 'CANCELLED';
      visitTypeId?: string;
      branchId?: string;
      from?: Date;
      to?: Date;
      studentId?: string;
    },
  ) {
    if (!auth.permissions.includes('visits.read') && !auth.permissions.includes('visits.scan'))
      throw Errors.forbidden();
    const from = q.from ?? new Date(Date.now() - 31 * 86_400_000);
    const to = q.to ? new Date(q.to.getTime() + 86_400_000) : new Date(Date.now() + 86_400_000);
    const branchWhere = q.branchId
      ? auth.branchIds === null || auth.branchIds.includes(q.branchId)
        ? { branchId: q.branchId }
        : { branchId: { in: [] } }
      : auth.branchIds === null
        ? {}
        : { branchId: { in: auth.branchIds } };
    const where: Prisma.VisitWhereInput = {
      checkedInAt: { gte: from, lt: to },
      ...branchWhere,
      ...(q.status ? { status: q.status } : {}),
      ...(q.visitTypeId ? { activities: { some: { visitTypeId: q.visitTypeId } } } : {}),
      ...(q.studentId ? { studentId: q.studentId } : {}),
      ...(q.q
        ? {
            student: {
              OR: [
                { fullNameEn: { contains: q.q, mode: 'insensitive' } },
                { fullNameSi: { contains: q.q } },
                { studentNo: { contains: q.q, mode: 'insensitive' } },
              ],
            },
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.visit.findMany({
        where,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: VISIT_INCLUDE,
        orderBy: [{ checkedInAt: 'desc' }, { id: 'desc' }],
      }),
      this.db.visit.count({ where }),
    ]);
    const sms = await this.deliveryStatus(rows.map((r) => r.id));
    return {
      data: rows.map((v) => ({ ...this.visitView(v), sms: sms.get(v.id) ?? { status: 'NONE', channels: [] } })),
      meta: { page: q.page, pageSize: q.pageSize, total },
    };
  }

  /** A student's own visit history (parent/student portal and staff view). */
  async studentHistory(auth: AuthContext, studentId: string, from?: Date, to?: Date) {
    await this.assertVisitAccess(auth, studentId);
    const rows = await this.db.visit.findMany({
      where: {
        studentId,
        checkedInAt: {
          gte: from,
          lt: to ? new Date(to.getTime() + 86_400_000) : new Date(Date.now() + 86_400_000),
        },
      },
      include: VISIT_INCLUDE,
      orderBy: { checkedInAt: 'desc' },
    });
    return rows
      .filter((v) => v.status !== 'CANCELLED')
      .map((v) => ({
        id: v.id,
        status: v.status,
        checkedInAt: v.checkedInAt,
        checkedOutAt: v.checkedOutAt,
        durationMinutes: v.durationMinutes,
        visitType: typeSummary(v.visitType),
        branch: v.branch,
        activities: v.activities.map((a) => ({
          id: a.id,
          visitType: typeSummary(a.visitType),
          startedAt: a.startedAt,
          endedAt: a.endedAt,
        })),
      }));
  }

  /** Daily / purpose / student summaries, total time, missing check-outs and message delivery for a period. */
  async report(
    auth: AuthContext,
    q: { q?: string; from: Date; to: Date; branchId?: string; visitTypeId?: string; studentId?: string },
  ) {
    if (!auth.permissions.includes('visits.read') && !auth.permissions.includes('visits.scan'))
      throw Errors.forbidden();
    const from = q.from;
    if (q.to < from) throw Errors.badRequest('INVALID_TIME');
    const to = new Date(q.to.getTime() + 86_400_000);
    const branchWhere = q.branchId
      ? auth.branchIds === null || auth.branchIds.includes(q.branchId)
        ? { branchId: q.branchId }
        : { branchId: { in: [] } }
      : auth.branchIds === null
        ? {}
        : { branchId: { in: auth.branchIds } };
    const where: Prisma.VisitWhereInput = {
      checkedInAt: { gte: from, lt: to },
      ...branchWhere,
      ...(q.visitTypeId ? { activities: { some: { visitTypeId: q.visitTypeId } } } : {}),
      ...(q.studentId ? { studentId: q.studentId } : {}),
      ...(q.q
        ? {
            student: {
              OR: [
                { fullNameEn: { contains: q.q, mode: 'insensitive' } },
                { fullNameSi: { contains: q.q } },
                { studentNo: { contains: q.q, mode: 'insensitive' } },
              ],
            },
          }
        : {}),
    };
    const rows = await this.db.visit.findMany({
      where,
      include: VISIT_INCLUDE,
      orderBy: { checkedInAt: 'asc' },
      take: 5001,
    });
    if (rows.length > 5000) throw Errors.badRequest('NARROW_DATE_RANGE');
    const sms = await this.deliveryStatus(rows.map((v) => v.id));
    const cfg = await this.settings();

    const daily = new Map<
      string,
      { date: string; visits: number; completed: number; active: number; cancelled: number; minutes: number }
    >();
    const byType = new Map<
      string,
      {
        visitTypeId: string;
        code: string;
        nameEn: string;
        nameSi: string;
        visits: number;
        minutes: number;
        students: Set<string>;
      }
    >();
    const byStudent = new Map<
      string,
      {
        studentId: string;
        studentNo: string | null;
        fullNameEn: string;
        fullNameSi: string | null;
        visits: number;
        minutes: number;
        lastVisitAt: string | null;
      }
    >();
    const missing: any[] = [];
    let totalMinutes = 0;
    let completed = 0;
    let active = 0;
    let cancelled = 0;
    let smsSent = 0;
    let smsFailed = 0;
    const now = new Date();

    for (const v of rows) {
      const date = colomboDateStr(v.checkedInAt);
      const day = daily.get(date) ?? { date, visits: 0, completed: 0, active: 0, cancelled: 0, minutes: 0 };
      day.visits += 1;
      if (v.status === 'CLOSED') {
        day.completed += 1;
        completed += 1;
      } else if (v.status === 'ACTIVE') {
        day.active += 1;
        active += 1;
      } else {
        day.cancelled += 1;
        cancelled += 1;
      }
      if (v.status === 'CANCELLED') {
        daily.set(date, day);
        continue;
      }
      const mins = v.durationMinutes ?? minutesBetween(v.checkedInAt, now);
      day.minutes += mins;
      totalMinutes += mins;
      daily.set(date, day);

      const counted = new Set<string>();
      for (const segment of v.activities) {
        const t = segment.visitType;
        const type = byType.get(t.id) ?? {
          visitTypeId: t.id,
          code: t.code,
          nameEn: t.nameEn,
          nameSi: t.nameSi,
          visits: 0,
          minutes: 0,
          students: new Set<string>(),
        };
        if (!counted.has(t.id)) type.visits += 1;
        counted.add(t.id);
        type.minutes += minutesBetween(segment.startedAt, segment.endedAt ?? now);
        type.students.add(v.studentId);
        byType.set(t.id, type);
      }

      const s = v.student;
      const stu = byStudent.get(v.studentId) ?? {
        studentId: v.studentId,
        studentNo: s.studentNo,
        fullNameEn: s.fullNameEn,
        fullNameSi: s.fullNameSi,
        visits: 0,
        minutes: 0,
        lastVisitAt: null,
      };
      stu.visits += 1;
      stu.minutes += mins;
      if (!stu.lastVisitAt || v.checkedInAt > new Date(stu.lastVisitAt))
        stu.lastVisitAt = v.checkedInAt.toISOString();
      byStudent.set(v.studentId, stu);

      if (
        v.status === 'ACTIVE' &&
        now.getTime() - colomboDay(v.checkedInAt).from.getTime() >=
          (cfg.closingHour * 60 + cfg.closingMinute + cfg.alertAfterMinutes) * 60_000
      )
        missing.push(v);

      const smsRow = sms.get(v.id);
      if (smsRow?.status === 'SENT') smsSent += 1;
      if (smsRow?.status === 'FAILED') smsFailed += 1;
    }

    return {
      range: { from: from.toISOString(), to: new Date(to.getTime() - 1).toISOString() },
      totals: {
        visits: rows.length,
        completed,
        active,
        cancelled,
        students: new Set(rows.map((v) => v.studentId)).size,
        totalMinutes,
        avgDurationMinutes: completed ? Math.round(totalMinutes / completed) : null,
        missingCheckOuts: missing.length,
        smsSent,
        smsFailed,
        purposes: byType.size,
      },
      daily: [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)),
      byType: [...byType.values()]
        .map(({ students, ...rest }) => ({ ...rest, students: students.size }))
        .sort((a, b) => b.visits - a.visits),
      byStudent: [...byStudent.values()]
        .sort((a, b) => b.visits - a.visits || b.minutes - a.minutes)
        .slice(0, 500),
      missing: missing.map((v) => ({
        ...this.visitView(v),
        sms: sms.get(v.id) ?? { status: 'NONE', channels: [] },
      })),
      records: rows
        .slice(-500)
        .reverse()
        .map((v) => ({ ...this.visitView(v), sms: sms.get(v.id) ?? { status: 'NONE', channels: [] } })),
    };
  }

  /** Message delivery per visit, from the notification rows the worker created for the visit event. */
  private async deliveryStatus(visitIds: string[]) {
    const out = new Map<
      string,
      {
        status: 'SENT' | 'QUEUED' | 'FAILED' | 'NONE';
        channels: { channel: string; status: string; event: string }[];
      }
    >();
    if (!visitIds.length) return out;
    try {
      const rows = await this.db.$queryRaw<{ visitId: string; channel: string; status: string; event: string }[]>`
        SELECT n.event, n.data->>'visitId' AS "visitId", d.channel::text AS channel, d.status::text AS status
        FROM "NotificationDelivery" d
        JOIN "Notification" n ON n.id = d."notificationId"
        WHERE d.channel = 'SMS' AND n.data->>'visitId' IN (${Prisma.join(visitIds)})
        ORDER BY d."createdAt" ASC`;
      for (const r of rows) {
        if (!r.visitId) continue;
        const cur = out.get(r.visitId) ?? {
          status: 'NONE' as const,
          channels: [] as { channel: string; status: string; event: string }[],
        };
        cur.channels.push({ event: r.event, channel: r.channel, status: r.status });
        const status = cur.channels.some((c) => c.status === 'FAILED')
          ? ('FAILED' as const)
          : cur.channels.some((c) => c.status === 'SENT' || c.status === 'DELIVERED')
            ? ('SENT' as const)
            : cur.channels.some((c) => c.status === 'QUEUED' || c.status === 'PROCESSING')
              ? ('QUEUED' as const)
              : cur.status;
        out.set(r.visitId, { status, channels: cur.channels });
      }
    } catch {
      // Delivery history is informative only; a failure here must never break the presence dashboard.
      return out;
    }
    return out;
  }

  /** In-app creation right after the scan commits; SMS/push are delivered by the worker from the outbox. */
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
}
