import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import type { Prisma } from '@skh/database';
import { paginationSchema } from '@skh/validation';
import { Auth, AuthContext, PrismaService, ZodPipe, Errors, RequirePermissions, audit, emit, assertBranch } from '../../common/core';
import { AccessService } from '../../common/access.service';

const AUD = ['PUBLIC', 'STUDENTS', 'PARENTS', 'TEACHERS', 'STAFF', 'CLASS'] as const;
const annSchema = z.object({
  titleEn: z.string().trim().min(3).max(150), titleSi: z.string().trim().max(150).optional(),
  bodyEn: z.string().trim().min(3).max(4000), bodySi: z.string().trim().max(4000).optional(),
  audience: z.enum(AUD), classId: z.string().uuid().optional(), branchId: z.string().uuid().optional(),
  isEmergency: z.boolean().default(false), publishAt: z.coerce.date().optional(),
}).strict().refine((v) => v.audience !== 'CLASS' || v.classId, { message: 'CLASS_REQUIRED' });

/** Announcements: staff publish; recipients are resolved in the worker and notified via the outbox. */
@ApiTags('communication')
@Controller()
export class CommunicationController {
  constructor(private db: PrismaService, private access: AccessService) {}

  @Get('announcements/manage') @RequirePermissions('announcements.manage')
  async list(@Auth() a: AuthContext, @Query(new ZodPipe(paginationSchema)) q: z.infer<typeof paginationSchema>) {
    const where: Prisma.AnnouncementWhereInput = {
      ...(a.branchIds === null ? {} : { OR: [{ branchId: { in: a.branchIds } }, { createdById: a.userId }] }),
      ...(a.role === 'TEACHER' || a.role === 'ASSISTANT_TEACHER' ? { createdById: a.userId } : {}),
      ...(q.q ? { titleEn: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    const [data, total] = await Promise.all([this.db.announcement.findMany({ where, orderBy: { publishAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }), this.db.announcement.count({ where })]);
    return { data, meta: { page: q.page, pageSize: q.pageSize, total } };
  }

  @Post('announcements') @RequirePermissions('announcements.manage')
  async create(@Auth() a: AuthContext, @Body(new ZodPipe(annSchema)) b: z.infer<typeof annSchema>) {
    // Branch-scoped staff must target their own branch; class announcements inherit the class branch.
    const isTeacher = a.role === 'TEACHER' || a.role === 'ASSISTANT_TEACHER';
    if (isTeacher && b.audience !== 'CLASS') throw Errors.forbidden('CLASS_ONLY');
    let branchId = b.branchId ?? null;
    if (b.classId) { const c = await this.access.assertClass(a, b.classId, 'announcements.manage'); branchId = c.branchId; }
    if (a.branchIds !== null) { if (!branchId) throw Errors.forbidden('BRANCH_SCOPE'); assertBranch(a, branchId); }
    if (b.isEmergency && !a.permissions.includes('notifications.send')) throw Errors.forbidden();
    const publishAt = b.publishAt ?? new Date();
    return { data: await this.db.$transaction(async (tx) => {
      const ann = await tx.announcement.create({ data: { ...b, classId: b.classId ?? null, branchId, publishAt, createdById: a.userId } });
      // Notify only once it is published; scheduled ones appear in feeds at publishAt without a push.
      if (publishAt <= new Date() && b.audience !== 'PUBLIC') await emit(tx, 'announcement.published', { announcementId: ann.id }, `announcement:${ann.id}`);
      await audit(tx, a, 'announcement.created', 'Announcement', ann.id, { audience: b.audience, classId: b.classId, isEmergency: b.isEmergency }, branchId ?? undefined);
      return ann;
    }) };
  }

  @Delete('announcements/:id') @HttpCode(204) @RequirePermissions('announcements.manage')
  async remove(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const ann = await this.db.announcement.findUnique({ where: { id } });
    if (!ann) throw Errors.notFound();
    if (a.branchIds !== null && (!ann.branchId || !a.branchIds.includes(ann.branchId))) throw Errors.forbidden('BRANCH_SCOPE');
    // Only the author, or staff who can send institute-wide messages, may remove an announcement.
    if (ann.createdById !== a.userId && !a.permissions.includes('notifications.send')) throw Errors.forbidden();
    await this.db.$transaction(async (tx) => { await tx.announcement.delete({ where: { id } }); await audit(tx, a, 'announcement.deleted', 'Announcement', id, { titleEn: ann.titleEn }); });
  }

  /** Announcements addressed to the signed-in user (by role, branch and classes). */
  @Get('me/announcements')
  async mine(@Auth() a: AuthContext) {
    const studentIds: string[] = a.studentId ? [a.studentId] : a.guardianId ? (await this.db.studentGuardian.findMany({ where: { guardianId: a.guardianId, verifiedAt: { not: null } }, select: { studentId: true } })).map((x) => x.studentId) : [];
    const students = await this.db.student.findMany({ where: { id: { in: studentIds } }, select: { branchId: true, enrollments: { where: { status: 'ACTIVE' }, select: { classId: true } } } });
    const teaching = a.teacherId ? (await this.db.classTeacher.findMany({ where: { teacherId: a.teacherId }, select: { classId: true } })).map((c) => c.classId) : [];
    const classIds = [...new Set([...students.flatMap((s) => s.enrollments.map((e) => e.classId)), ...teaching])];
    const branches = [...new Set(students.map((s) => s.branchId))];
    const auds: string[] = ['PUBLIC'];
    if (a.role === 'STUDENT') auds.push('STUDENTS'); else if (a.role === 'PARENT') auds.push('PARENTS'); else if (a.teacherId) auds.push('TEACHERS'); else auds.push('STAFF');
    const branchOk = a.branchIds === null && !students.length ? {} : { OR: [{ branchId: null }, { branchId: { in: a.branchIds ?? branches } }] };
    const data = await this.db.announcement.findMany({
      where: { publishAt: { lte: new Date() }, AND: [branchOk, { OR: [{ audience: { in: auds } }, { audience: 'CLASS', classId: { in: classIds } }] }] },
      orderBy: [{ isEmergency: 'desc' }, { publishAt: 'desc' }], take: 30,
      select: { id: true, titleEn: true, titleSi: true, bodyEn: true, bodySi: true, audience: true, isEmergency: true, publishAt: true },
    });
    return { data };
  }
}
