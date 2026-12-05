import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { paginationSchema } from '@skh/validation';
import { Auth, AuthContext, Errors, PrismaService, RequirePermissions, ZodPipe, assertBranch, audit, branchFilter, emit, nextDocumentNumber, randomToken } from '../../common/core';

const uuid = z.string().uuid();
const studentSel = { select: { id: true, studentNo: true, fullNameEn: true, fullNameSi: true, branchId: true } } as const;

/** Staff views of certificates and subscriptions, scoped by the student's branch. */
@ApiTags('admin')
@Controller('admin')
export class RecordsController {
  constructor(private db: PrismaService) {}

  @Get('certificates')
  async certificates(@Auth() a: AuthContext, @Query(new ZodPipe(paginationSchema.extend({ status: z.enum(['valid', 'revoked']).optional(), type: z.string().max(30).optional() }))) q: any) {
    if (!a.permissions.includes('certificates.issue') && !a.permissions.includes('certificates.revoke')) throw Errors.forbidden();
    const where: any = {
      student: { ...branchFilter(a), ...(q.q ? { OR: [{ fullNameEn: { contains: q.q, mode: 'insensitive' } }, { studentNo: { contains: q.q, mode: 'insensitive' } }] } : {}) },
      ...(q.status === 'valid' ? { revokedAt: null } : q.status === 'revoked' ? { revokedAt: { not: null } } : {}),
      ...(q.type ? { type: q.type } : {}),
    };
    const [data, total] = await Promise.all([
      this.db.certificate.findMany({ where, skip: (q.page - 1) * q.pageSize, take: q.pageSize, orderBy: { issuedAt: 'desc' },
        select: { id: true, number: true, verifyCode: true, type: true, titleEn: true, titleSi: true, issuedAt: true, revokedAt: true, revokeReason: true, student: studentSel, course: { select: { titleEn: true } } } }),
      this.db.certificate.count({ where }),
    ]);
    return { data, meta: { page: q.page, pageSize: q.pageSize, total } };
  }

  /** Manual issue for achievements and workshops. Course completion certificates are issued automatically. */
  @Post('certificates') @RequirePermissions('certificates.issue')
  async issue(@Auth() a: AuthContext, @Body(new ZodPipe(z.object({ studentId: uuid, type: z.enum(['ACHIEVEMENT', 'WORKSHOP', 'PROFESSIONAL']), titleEn: z.string().trim().min(3).max(160), titleSi: z.string().trim().max(160).optional().nullable() }))) b: { studentId: string; type: string; titleEn: string; titleSi?: string | null }) {
    const s = await this.db.student.findUnique({ where: { id: b.studentId }, select: { branchId: true, status: true } });
    if (!s) throw Errors.notFound();
    assertBranch(a, s.branchId);
    if (s.status !== 'ACTIVE' && s.status !== 'ALUMNI') throw Errors.badRequest('STUDENT_NOT_ACTIVE');
    const c = await this.db.$transaction(async (tx) => {
      const number = await nextDocumentNumber(tx, 'CERT', 'CERT-{YYYY}-{SEQ6}');
      const c = await tx.certificate.create({ data: { number, verifyCode: randomToken(9), studentId: b.studentId, type: b.type, titleEn: b.titleEn, titleSi: b.titleSi ?? null, issuedById: a.userId } });
      await emit(tx, 'certificate.issued', { certificateId: c.id, studentId: b.studentId }, `certificate.issued:${c.id}`);
      await audit(tx, a, 'certificate.issued', 'Certificate', c.id, { type: b.type, studentId: b.studentId });
      return c;
    });
    return { data: { id: c.id, number: c.number, verifyCode: c.verifyCode } };
  }

  @Get('subscriptions') @RequirePermissions('subscriptions.read')
  async subscriptions(@Auth() a: AuthContext, @Query(new ZodPipe(paginationSchema.extend({ status: z.enum(['PENDING', 'ACTIVE', 'GRACE_PERIOD', 'EXPIRED', 'CANCELLED', 'SUSPENDED', 'REFUNDED']).optional(), packageId: uuid.optional() }))) q: any) {
    const where: any = {
      student: { ...branchFilter(a), ...(q.q ? { OR: [{ fullNameEn: { contains: q.q, mode: 'insensitive' } }, { studentNo: { contains: q.q, mode: 'insensitive' } }] } : {}) },
      ...(q.status ? { status: q.status } : {}), ...(q.packageId ? { packageId: q.packageId } : {}),
    };
    const [data, total, counts] = await Promise.all([
      this.db.subscription.findMany({ where, skip: (q.page - 1) * q.pageSize, take: q.pageSize, orderBy: { createdAt: 'desc' },
        select: { id: true, status: true, startsAt: true, endsAt: true, graceEndsAt: true, autoRenew: true, createdAt: true, student: studentSel, package: { select: { id: true, nameEn: true, nameSi: true, type: true, price: true } }, invoice: { select: { number: true, status: true } } } }),
      this.db.subscription.count({ where }),
      this.db.subscription.groupBy({ by: ['status'], where: { student: branchFilter(a) }, _count: true }),
    ]);
    return { data, meta: { page: q.page, pageSize: q.pageSize, total, counts: Object.fromEntries(counts.map((c) => [c.status, c._count])) } };
  }
}
