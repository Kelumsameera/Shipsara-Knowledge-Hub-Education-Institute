import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { paginationSchema } from '@skh/validation';
import { publicSiteUrl } from '@skh/config/dist/siteUrl';
import { Auth, AuthContext, Errors, PrismaService, RequirePermissions, ZodPipe, assertBranch, audit, branchFilter, emit, nextDocumentNumber, randomToken } from '../../common/core';
import { sendPrivateInline, sendPrivateInlineBytes, mimeOf } from '../../common/files';
import { CARD_STUDENT_SELECT, loadInstituteContact, toCardData } from '../../common/cardData';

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

  @Get('certificates/:id/pdf')
  async certificatePdf(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    if (!a.permissions.includes('certificates.issue') && !a.permissions.includes('certificates.revoke')) throw Errors.forbidden();
    const c = await this.db.certificate.findUnique({ where: { id }, include: { student: { select: { fullNameEn: true, branchId: true } }, course: { select: { titleEn: true } } } });
    if (!c) throw Errors.notFound();
    assertBranch(a, c.student.branchId);
    const width = 595.28, height = 841.89;
    const doc = new PDFDocument({ size: [width, height], margin: 0 });
    res.status(200).set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${c.number.replace(/[^\w-]+/g, '-')}.pdf"`, 'Cache-Control': 'private, no-store' });
    doc.pipe(res);
    doc.rect(0, 0, width, height).fill('#fffdf8');
    doc.lineWidth(3).strokeColor('#6a20bd').rect(28, 28, width - 56, height - 56).stroke();
    doc.font('Helvetica-Bold').fontSize(28).fillColor('#310D70').text('SIPSARA KNOWLEDGE HUB', 60, 120, { width: width - 120, align: 'center' });
    doc.font('Helvetica').fontSize(14).fillColor('#5c536a').text('CERTIFICATE OF ACHIEVEMENT', 60, 175, { width: width - 120, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(30).fillColor('#211831').text(c.titleEn, 60, 250, { width: width - 120, align: 'center' });
    doc.font('Helvetica').fontSize(16).fillColor('#211831').text('This certificate is proudly presented to', 60, 330, { width: width - 120, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(25).fillColor('#310D70').text(c.student.fullNameEn, 60, 370, { width: width - 120, align: 'center' });
    if (c.course?.titleEn) doc.font('Helvetica').fontSize(15).fillColor('#211831').text(`Course: ${c.course.titleEn}`, 60, 430, { width: width - 120, align: 'center' });
    doc.font('Helvetica').fontSize(12).fillColor('#5c536a').text(`Certificate No: ${c.number}\nIssued: ${c.issuedAt.toISOString().slice(0, 10)}${c.revokedAt ? `\nStatus: REVOKED` : ''}`, 65, 690);
    const verifyUrl = `${publicSiteUrl()}/verify/${c.verifyCode}`;
    const qr = await QRCode.toBuffer(verifyUrl, { type: 'png', width: 180, margin: 1 });
    doc.image(qr, width - 170, 655, { width: 90, height: 90 });
    doc.font('Helvetica').fontSize(9).fillColor('#5c536a').text('Scan to verify', width - 180, 750, { width: 110, align: 'center' });
    doc.fontSize(7).text(verifyUrl, width - 225, 764, { width: 190, align: 'center' });
    await new Promise<void>((resolve) => { doc.on('end', () => resolve()); doc.end(); });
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

/**
 * Printed ID cards. The QR holds only `C1.<opaque card secret>`, no personal data. Card secrets let anyone mark
 * attendance with the card, so they are only released to staff who manage students, by POST (never in URLs),
 * and every print or reissue is audited. Reissuing rotates the secret so a lost card stops working at once.
 */
@ApiTags('admin')
@Controller('admin/id-cards')
export class IdCardsController {
  constructor(private db: PrismaService) {}

  @Post(':id/preview') @RequirePermissions('students.manage')
  async preview(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const s = await this.db.student.findFirst({ where: { id, status: 'ACTIVE', deletedAt: null, ...branchFilter(a) }, select: CARD_STUDENT_SELECT });
    if (!s) throw Errors.notFound();
    assertBranch(a, s.branchId);
    await audit(this.db, a, 'idcard.previewed', 'Student', id, {}, s.branchId);
    const cardData = toCardData(s, await loadInstituteContact(this.db));
    const { qrSecret, branchId, photoKey, photo, guardians, emergencyName, emergencyPhone, ...card } = s;
    void branchId; void guardians; void emergencyName; void emergencyPhone;
    return { data: { ...card, cardData, hasPhoto: !!(photoKey || photo), photoUrl: photoKey || photo ? `/api/v1/admin/id-cards/${id}/photo` : null, qr: `C1.${qrSecret}` } };
  }

  @Get(':id/photo') @RequirePermissions('students.manage')
  async photo(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const s = await this.db.student.findFirst({ where: { id, status: 'ACTIVE', deletedAt: null, ...branchFilter(a) }, select: { branchId: true, photoKey: true, photo: { select: { data: true, mimeType: true } } } });
    if (!s || (!s.photo && !s.photoKey)) throw Errors.notFound();
    assertBranch(a, s.branchId);
    if (s.photo) {
      sendPrivateInlineBytes(res, s.photo.data, 'student-photo', s.photo.mimeType);
      return;
    }
    if (!s.photoKey) throw Errors.notFound();
    const ext = s.photoKey.split('.').pop()!.toLowerCase();
    sendPrivateInline(res, s.photoKey.replace(/\.\w+$/, ''), `student-photo.${ext}`, mimeOf(`x.${ext}`));
  }

  @Post() @RequirePermissions('students.manage')
  async cards(@Auth() a: AuthContext, @Body(new ZodPipe(z.object({ studentIds: z.array(uuid).min(1).max(200) }))) b: { studentIds: string[] }) {
    const rows = await this.db.student.findMany({
      where: { id: { in: b.studentIds }, status: 'ACTIVE', deletedAt: null, ...branchFilter(a) },
      select: CARD_STUDENT_SELECT,
      orderBy: { studentNo: 'asc' },
    });
    await audit(this.db, a, 'idcard.printed', 'Student', undefined, { count: rows.length, studentIds: rows.map((r) => r.id) });
    const inst = await loadInstituteContact(this.db);
    return {
      data: rows.map((row) => {
        const { qrSecret, photoKey, photo, guardians, emergencyName, emergencyPhone, branchId, ...s } = row;
        void guardians; void emergencyName; void emergencyPhone; void branchId;
        return {
          ...s,
          cardData: toCardData(row, inst),
          hasPhoto: !!(photoKey || photo),
          photoUrl: photoKey || photo ? `/api/v1/admin/id-cards/${s.id}/photo` : null,
          qr: `C1.${qrSecret}`,
        };
      }),
      meta: { skipped: b.studentIds.length - rows.length },
    };
  }

  @Post(':id/reissue') @RequirePermissions('students.manage')
  async reissue(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const s = await this.db.student.findUnique({ where: { id }, select: { branchId: true } });
    if (!s) throw Errors.notFound();
    assertBranch(a, s.branchId);
    await this.db.student.update({ where: { id }, data: { qrSecret: randomUUID(), cardIssuedAt: new Date() } });
    await audit(this.db, a, 'idcard.reissued', 'Student', id);
    return { data: { reissued: true } };
  }
}
