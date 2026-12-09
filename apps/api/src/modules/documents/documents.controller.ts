import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { readFileSync } from 'node:fs';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { ApiTags } from '@nestjs/swagger';
import { Prisma } from '@skh/database';
import { z } from 'zod';
import { paginationSchema } from '@skh/validation';
import { Auth, AuthContext, Errors, PrismaService, RequirePermissions, ZodPipe, assertBranch, audit, branchFilter } from '../../common/core';
import { acceptUpload, discard, privateUpload, readPrivateBytesOptional, sendPrivateInline, sendPrivateInlineBytes } from '../../common/files';

function tryDrawPdfImage(doc: PDFKit.PDFDocument, bytes: Uint8Array | null | undefined, x: number, y: number, w: number, h: number) {
  if (!bytes || !bytes.byteLength) return;
  try {
    doc.image(Buffer.from(bytes), x, y, { fit: [w, h], align: 'center', valign: 'center' });
  } catch {
    /* Unsupported image format (e.g. WebP) or unreadable legacy bytes are skipped instead of aborting the PDF stream. */
  }
}

const definitionSchema = z.object({
  elements: z.array(z.record(z.unknown())).max(500),
  pages: z.number().int().min(1).max(50).optional(),
}).passthrough();

const templateBodySchema = z.object({
  name: z.string().trim().min(2).max(160),
  documentType: z.string().trim().min(2).max(60),
  language: z.enum(['en', 'si']).default('en'),
  branchId: z.string().uuid().nullable().optional(),
  widthMm: z.number().positive().min(20).max(1000).default(210),
  heightMm: z.number().positive().min(20).max(1000).default(297),
  orientation: z.enum(['portrait', 'landscape']).default('portrait'),
  definition: definitionSchema,
  isDefault: z.boolean().optional(),
});

const ASSET_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

@ApiTags('documents')
@Controller('admin/documents')
export class DocumentsController {
  constructor(private db: PrismaService) {}

  @Get('assets')
  @RequirePermissions('documents.view')
  async assets(@Auth() a: AuthContext) {
    const rows = await this.db.documentAsset.findMany({
      where: { deletedAt: null, ...(a.branchIds === null ? {} : { OR: [{ branchId: null }, { branchId: { in: a.branchIds } }] }) },
      orderBy: { createdAt: 'desc' }, take: 200,
      select: { id: true, name: true, assetType: true, mimeType: true, size: true, branchId: true, createdAt: true },
    });
    return { data: rows.map((row) => ({ ...row, url: `/api/v1/admin/documents/assets/${row.id}/file` })) };
  }

  @Post('assets')
  @RequirePermissions('documents.template.edit')
  @UseInterceptors(FileInterceptor('file', privateUpload('document-assets', 8 * 1024 * 1024, ASSET_TYPES)))
  async uploadAsset(@Auth() a: AuthContext, @UploadedFile() file?: { path: string; mimetype: string; size: number; originalname: string }) {
    acceptUpload(file, 'document-assets');
    const branchId = a.branchIds === null ? null : a.branchIds.length === 1 ? a.branchIds[0] : null;
    try {
      const asset = await this.db.documentAsset.create({ data: { name: file!.originalname.slice(0, 160), assetType: 'IMAGE', mimeType: file!.mimetype, size: file!.size, data: readFileSync(file!.path), storageKey: null, branchId, createdById: a.userId } });
      await audit(this.db, a, 'document.asset.uploaded', 'DocumentAsset', asset.id, { name: asset.name, mimeType: asset.mimeType }, branchId ?? undefined);
      discard(file);
      return { data: { id: asset.id, name: asset.name, assetType: asset.assetType, mimeType: asset.mimeType, size: asset.size, branchId: asset.branchId, url: `/api/v1/admin/documents/assets/${asset.id}/file` } };
    } catch (error) { discard(file); throw error; }
  }

  @Get('assets/:id/file')
  @RequirePermissions('documents.view')
  async assetFile(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const asset = await this.db.documentAsset.findFirst({
      where: { id, deletedAt: null, ...(a.branchIds === null ? {} : { OR: [{ branchId: null }, { branchId: { in: a.branchIds } }] }) },
      select: { name: true, mimeType: true, data: true, storageKey: true },
    });
    if (!asset) throw Errors.notFound();
    if (asset.data) {
      sendPrivateInlineBytes(res, asset.data, asset.name, asset.mimeType);
      return;
    }
    if (!asset.storageKey) throw Errors.notFound();
    sendPrivateInline(res, asset.storageKey, asset.name, asset.mimeType);
  }

  @Delete('assets/:id')
  @RequirePermissions('documents.template.edit')
  async archiveAsset(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const asset = await this.db.documentAsset.findFirst({
      where: { id, deletedAt: null, ...(a.branchIds === null ? {} : { OR: [{ branchId: null }, { branchId: { in: a.branchIds } }] }) },
      select: { id: true, branchId: true },
    });
    if (!asset) throw Errors.notFound();
    await this.db.documentAsset.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(this.db, a, 'document.asset.archived', 'DocumentAsset', id, {}, asset.branchId ?? undefined);
    return { data: { archived: true } };
  }

  /** Render a persisted template with an authorized student snapshot as a real PDF. */
  @Get('templates/:templateId/students/:studentId/pdf')
  @RequirePermissions('documents.view')
  async studentPdf(@Auth() a: AuthContext, @Param('templateId', ParseUUIDPipe) templateId: string, @Param('studentId', ParseUUIDPipe) studentId: string, @Query('side') side: 'front' | 'back' | 'both' = 'both', @Res() res: Response) {
    const template = await this.db.documentTemplate.findFirst({ where: { id: templateId, deletedAt: null, ...branchFilter(a) } });
    const student = await this.db.student.findFirst({ where: { id: studentId, status: 'ACTIVE', deletedAt: null, ...branchFilter(a) }, select: { id: true, branchId: true, studentNo: true, fullNameEn: true, fullNameSi: true, preferredName: true, qrSecret: true, photoKey: true, photo: { select: { data: true, mimeType: true } }, grade: { select: { nameEn: true, nameSi: true } }, branch: { select: { name: true, nameSi: true } } } });
    if (!template || !student) throw Errors.notFound();
    assertBranch(a, student.branchId);
    if (template.branchId && template.branchId !== student.branchId) throw Errors.notFound();
    const definition = template.definition as { elements?: Array<Record<string, unknown>>; backElements?: Array<Record<string, unknown>>; background?: string };
    const assetIds = [...(definition.elements ?? []), ...(definition.backElements ?? [])].map((e) => typeof e.assetId === 'string' ? e.assetId : null).filter((id): id is string => !!id);
    const assets = assetIds.length ? await this.db.documentAsset.findMany({ where: { id: { in: assetIds }, deletedAt: null, ...(a.branchIds === null ? {} : { OR: [{ branchId: null }, { branchId: { in: a.branchIds } }] }) }, select: { id: true, storageKey: true, mimeType: true, data: true } }) : [];
    const assetBytesById = new Map(assets.map((asset) => [
      asset.id,
      asset.data ?? (asset.storageKey ? readPrivateBytesOptional(asset.storageKey) : null),
    ]));
    const studentPhoto = student.photo
      ? Buffer.from(student.photo.data)
      : student.photoKey
        ? readPrivateBytesOptional(student.photoKey.replace(/\.\w+$/, ""))
        : null;
    const mm = (v: unknown, fallback: number) => Number.isFinite(Number(v)) ? Number(v) : fallback;
    const pt = (v: number) => v * 72 / 25.4;
    const width = pt(template.widthMm), height = pt(template.heightMm);
    const pages = side === 'front' ? ['front'] : side === 'back' ? ['back'] : ['front', 'back'];
    const doc = new PDFDocument({ size: [width, height], margin: 0, compress: true, autoFirstPage: false });
    res.status(200).set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${template.name.replace(/[^\w-]+/g, '-')}-${side}.pdf"`, 'Cache-Control': 'private, no-store' });
    doc.pipe(res);
    const value = (binding: string | undefined) => {
      switch (binding) {
        case 'student.fullName': return student.fullNameEn;
        case 'student.preferredName': return student.preferredName || student.fullNameEn;
        case 'student.studentId': return student.studentNo || '';
        case 'student.grade': return student.grade?.nameEn || '';
        case 'student.branch': return student.branch.name || '';
        case 'student.gradeBranch': return `${student.grade?.nameEn || ''}\n${student.branch.name || ''}`;
        case 'student.academicYear': return '';
        case 'institute.name': return 'SIPSARA KNOWLEDGE HUB';
        case 'student.attendanceQr': return '';
        default: return '';
      }
    };
    const colour = (v: unknown, fallback: string) => typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : fallback;
    for (const page of pages) {
      doc.addPage({ size: [width, height], margin: 0 });
      const elements = page === 'back' ? definition.backElements ?? [] : definition.elements ?? [];
      doc.rect(0, 0, width, height).fill(colour(definition.background, '#FFFFFF'));
      for (const raw of elements) {
      const x = pt(mm(raw.x, 0)), y = pt(mm(raw.y, 0)), w = pt(mm(raw.w, 20)), h = pt(mm(raw.h, 10));
      const kind = String(raw.kind ?? 'text');
      const color = colour(raw.color, '#211831');
      const bg = colour(raw.background, 'transparent');
      if (bg !== 'transparent') doc.save().fillColor(bg).rect(x, y, w, h).fill().restore();
      if (kind === 'qr') {
        const png = await QRCode.toBuffer(`C1.${student.qrSecret}`, { type: 'png', width: Math.max(256, Math.round(w / 72 * 600)), margin: 1, color: { dark: '#000000', light: '#FFFFFF' } });
        doc.image(png, x, y, { width: w, height: h });
      } else if ((kind === 'image' || kind === 'photo' || kind === 'logo') && typeof raw.assetId === 'string' && assetBytesById.has(raw.assetId)) {
        tryDrawPdfImage(doc, assetBytesById.get(raw.assetId), x, y, w, h);
      } else if (kind === 'photo' && studentPhoto) {
        tryDrawPdfImage(doc, studentPhoto, x, y, w, h);
      } else if (kind === 'rectangle' || kind === 'circle' || kind === 'line') {
        doc.save().lineWidth(Math.max(0, pt(mm(raw.borderWidth, kind === 'line' ? 1 : 0.3)))).fillColor(color).strokeColor(color);
        if (kind === 'circle') doc.circle(x + w / 2, y + h / 2, Math.min(w, h) / 2).stroke();
        else if (kind === 'line') doc.moveTo(x, y + h / 2).lineTo(x + w, y + h / 2).stroke();
        else doc.rect(x, y, w, h).stroke();
        doc.restore();
      } else {
        const text = value(typeof raw.binding === 'string' ? raw.binding : undefined) || String(raw.text ?? '');
        doc.fillColor(color).fontSize(Math.max(5, Math.min(120, mm(raw.fontSize, 12)))).font('Helvetica').text(text, x, y, { width: w, height: h, align: raw.textAlign === 'center' || raw.textAlign === 'right' ? raw.textAlign : 'left', lineBreak: false });
      }
      }
    }
    await new Promise<void>((resolve) => { doc.on('end', () => resolve()); doc.end(); });
  }

  @Get('templates')
  async list(@Auth() a: AuthContext, @Query(new ZodPipe(paginationSchema.extend({
    documentType: z.string().max(60).optional(),
  }))) q: { page: number; pageSize: number; q?: string; documentType?: string }) {
    if (!a.permissions.includes('documents.view') && !a.permissions.includes('documents.template.edit')) throw Errors.forbidden();
    const where = {
      deletedAt: null,
      ...(a.branchIds === null ? {} : { OR: [{ branchId: null }, { branchId: { in: a.branchIds } }] }),
      ...(q.documentType ? { documentType: q.documentType } : {}),
      ...(q.q ? { name: { contains: q.q, mode: 'insensitive' as const } } : {}),
    };
    const [data, total] = await Promise.all([
      this.db.documentTemplate.findMany({
        where, skip: (q.page - 1) * q.pageSize, take: q.pageSize,
        orderBy: { updatedAt: 'desc' },
        include: { branch: { select: { id: true, name: true, nameSi: true } }, versions: { orderBy: { version: 'desc' }, take: 1 } },
      }),
      this.db.documentTemplate.count({ where }),
    ]);
    return { data, meta: { page: q.page, pageSize: q.pageSize, total } };
  }

  @Post('templates')
  @RequirePermissions('documents.template.create')
  async create(@Auth() a: AuthContext, @Body(new ZodPipe(templateBodySchema)) b: z.infer<typeof templateBodySchema>) {
    const branchId = b.branchId !== undefined
      ? b.branchId
      : a.branchIds === null
        ? null
        : a.branchIds.length === 1
          ? a.branchIds[0]
          : null;
    if (a.branchIds !== null && !branchId) throw Errors.badRequest('BRANCH_SELECTION_REQUIRED');
    if (branchId) assertBranch(a, branchId);
    if (b.isDefault) await this.db.documentTemplate.updateMany({ where: { documentType: b.documentType, ...(branchId ? { branchId } : { branchId: null }), deletedAt: null }, data: { isDefault: false } });
    const template = await this.db.documentTemplate.create({
      data: {
        name: b.name, documentType: b.documentType, language: b.language, branchId,
        widthMm: b.widthMm, heightMm: b.heightMm, orientation: b.orientation,
        definition: b.definition as Prisma.InputJsonValue, isDefault: b.isDefault ?? false,
        createdById: a.userId, updatedById: a.userId,
      },
    });
    await audit(this.db, a, 'document.template.created', 'DocumentTemplate', template.id, { name: b.name, documentType: b.documentType }, branchId ?? undefined);
    return { data: template };
  }

  @Get('templates/:id')
  @RequirePermissions('documents.view')
  async get(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const template = await this.db.documentTemplate.findFirst({ where: { id, deletedAt: null, ...branchFilter(a) }, include: { branch: true, versions: { orderBy: { version: 'desc' } } } });
    if (!template) throw Errors.notFound();
    return { data: template };
  }

  @Patch('templates/:id')
  @RequirePermissions('documents.template.edit')
  async update(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(templateBodySchema.partial().extend({ changeNote: z.string().trim().max(300).optional() }))) b: Partial<z.infer<typeof templateBodySchema>> & { changeNote?: string }) {
    const template = await this.db.documentTemplate.findFirst({ where: { id, deletedAt: null, ...branchFilter(a) } });
    if (!template) throw Errors.notFound();
    if (b.branchId) assertBranch(a, b.branchId);
    if (b.isDefault) {
      const documentType = b.documentType ?? template.documentType;
      const branchId = b.branchId === undefined ? template.branchId : b.branchId;
      await this.db.documentTemplate.updateMany({ where: { id: { not: id }, documentType, ...(branchId ? { branchId } : { branchId: null }), deletedAt: null }, data: { isDefault: false } });
    }
    const updated = await this.db.documentTemplate.update({
      where: { id },
      data: {
        ...(b.name !== undefined ? { name: b.name } : {}),
        ...(b.documentType !== undefined ? { documentType: b.documentType } : {}),
        ...(b.language !== undefined ? { language: b.language } : {}),
        ...(b.branchId !== undefined ? { branchId: b.branchId } : {}),
        ...(b.widthMm !== undefined ? { widthMm: b.widthMm } : {}),
        ...(b.heightMm !== undefined ? { heightMm: b.heightMm } : {}),
        ...(b.orientation !== undefined ? { orientation: b.orientation } : {}),
        ...(b.definition !== undefined ? { definition: b.definition as Prisma.InputJsonValue } : {}),
        ...(b.isDefault !== undefined ? { isDefault: b.isDefault } : {}),
        ...(b.definition !== undefined || b.widthMm !== undefined || b.heightMm !== undefined || b.orientation !== undefined ? { status: 'DRAFT' as const } : {}),
        updatedById: a.userId,
      },
    });
    await audit(this.db, a, 'document.template.edited', 'DocumentTemplate', id, { fields: Object.keys(b).filter((k) => k !== 'definition') }, updated.branchId ?? undefined);
    return { data: updated };
  }

  @Post('templates/:id/publish')
  @RequirePermissions('documents.template.publish')
  async publish(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(z.object({ changeNote: z.string().trim().max(300).optional() }))) b: { changeNote?: string }) {
    const template = await this.db.documentTemplate.findFirst({ where: { id, deletedAt: null, ...branchFilter(a) } });
    if (!template) throw Errors.notFound();
    const published = await this.db.$transaction(async (tx) => {
      const latest = await tx.documentTemplateVersion.findFirst({ where: { templateId: id }, orderBy: { version: 'desc' } });
      const version = await tx.documentTemplateVersion.create({
        data: {
          templateId: id, version: (latest?.version ?? 0) + 1, definition: template.definition as Prisma.InputJsonValue,
          widthMm: template.widthMm, heightMm: template.heightMm, orientation: template.orientation,
          changeNote: b.changeNote, createdById: a.userId,
        },
      });
      await tx.documentTemplate.update({ where: { id }, data: { status: 'PUBLISHED', updatedById: a.userId } });
      await audit(tx, a, 'document.template.published', 'DocumentTemplate', id, { version: version.version, changeNote: b.changeNote }, template.branchId ?? undefined);
      return version;
    });
    return { data: published };
  }

  @Post('templates/:id/duplicate')
  @RequirePermissions('documents.template.create')
  async duplicate(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const template = await this.db.documentTemplate.findFirst({ where: { id, deletedAt: null, ...branchFilter(a) } });
    if (!template) throw Errors.notFound();
    const branchId = template.branchId ?? (a.branchIds === null ? null : a.branchIds.length === 1 ? a.branchIds[0] : null);
    if (a.branchIds !== null && !branchId) throw Errors.badRequest('BRANCH_SELECTION_REQUIRED');
    const copy = await this.db.documentTemplate.create({
      data: {
        name: `${template.name} (Copy)`, documentType: template.documentType, language: template.language,
        branchId, widthMm: template.widthMm, heightMm: template.heightMm, orientation: template.orientation,
        definition: template.definition as Prisma.InputJsonValue, status: 'DRAFT',
        createdById: a.userId, updatedById: a.userId,
      },
    });
    await audit(this.db, a, 'document.template.duplicated', 'DocumentTemplate', copy.id, { sourceId: id }, copy.branchId ?? undefined);
    return { data: copy };
  }

  @Post('templates/:id/rollback/:versionId')
  @RequirePermissions('documents.template.edit')
  async rollback(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Param('versionId', ParseUUIDPipe) versionId: string) {
    const template = await this.db.documentTemplate.findFirst({ where: { id, deletedAt: null, ...branchFilter(a) } });
    if (!template) throw Errors.notFound();
    const version = await this.db.documentTemplateVersion.findFirst({ where: { id: versionId, templateId: id } });
    if (!version) throw Errors.notFound();
    const updated = await this.db.documentTemplate.update({
      where: { id },
      data: {
        definition: version.definition as Prisma.InputJsonValue, widthMm: version.widthMm, heightMm: version.heightMm,
        orientation: version.orientation, status: 'DRAFT', updatedById: a.userId,
      },
    });
    await audit(this.db, a, 'document.template.rollback', 'DocumentTemplate', id, { versionId, version: version.version }, template.branchId ?? undefined);
    return { data: updated };
  }

  @Delete('templates/:id')
  @RequirePermissions('documents.template.edit')
  async archive(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const template = await this.db.documentTemplate.findFirst({ where: { id, deletedAt: null, ...branchFilter(a) } });
    if (!template) throw Errors.notFound();
    await this.db.documentTemplate.update({ where: { id }, data: { deletedAt: new Date(), status: 'ARCHIVED', isDefault: false, updatedById: a.userId } });
    await audit(this.db, a, 'document.template.archived', 'DocumentTemplate', id, {}, template.branchId ?? undefined);
    return { data: { archived: true } };
  }
}
