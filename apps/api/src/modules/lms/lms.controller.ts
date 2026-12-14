import { persistFile, removeStoredFile, sendStored } from '../../common/stored';
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { diskStorage } from 'multer';
import { createReadStream, mkdirSync, statSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { Prisma } from '@skh/database';
import { Auth, AuthContext, Errors, assertBranch, PrismaService, Public, RequirePermissions, ZodPipe, patchOf, audit, emit, hmac, nextDocumentNumber, randomToken, safeEqual, AppError } from '../../common/core';
import { AccessService } from '../../common/access.service';
import { isDeployed } from '../../env';
import { partPlan } from '../../common/objectStore';
import { resolveStorage } from '../../common/storage';

const uuid = z.string().uuid();
export const STORAGE_DIR = path.resolve(process.env.STORAGE_DIR ?? path.join(__dirname, '../../../../../storage'));
const VIDEO_DIR = path.join(STORAGE_DIR, 'videos');
const RESOURCE_DIR = path.join(STORAGE_DIR, 'resources');
const COURSE_DIR = path.join(STORAGE_DIR, 'course-images');
mkdirSync(VIDEO_DIR, { recursive: true });
mkdirSync(RESOURCE_DIR, { recursive: true });
mkdirSync(COURSE_DIR, { recursive: true });
const MEDIA_SECRET = () => process.env.MEDIA_SIGNING_SECRET ?? process.env.QR_SIGNING_SECRET ?? 'dev-only';
const STREAM_TTL = 15 * 60; // seconds
/** Documents, slides, sheets, archives and pictures a teacher may attach to a lesson. */
export const RESOURCE_MIME = /^(application\/(pdf|zip|x-zip-compressed|msword|vnd\.ms-excel|vnd\.ms-powerpoint|vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|presentationml\.presentation|spreadsheetml\.sheet))|image\/(png|jpeg|webp))$/;
const isTeacher = (a: AuthContext) => a.role === 'TEACHER' || a.role === 'ASSISTANT_TEACHER';
type Upload = { path: string; mimetype: string; size: number; originalname: string };

/** Short-lived stream token bound to the asset and the viewer; the storage key never leaves the server. */
export function signStream(assetId: string, userId: string, now = Date.now()) {
  const exp = Math.floor(now / 1000) + STREAM_TTL;
  return `${assetId}.${userId}.${exp}.${hmac(MEDIA_SECRET(), `${assetId}.${userId}.${exp}`)}`;
}
export function verifyStream(token: string, now = Date.now()) {
  const [assetId, userId, exp, sig] = token.split('.');
  if (!assetId || !userId || !exp || !sig) return null;
  if (!safeEqual(sig, hmac(MEDIA_SECRET(), `${assetId}.${userId}.${exp}`))) return null;
  if (Number(exp) * 1000 < now) return null;
  return { assetId, userId };
}

const courseBody = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,80}$/), titleEn: z.string().trim().min(2).max(200), titleSi: z.string().max(200).optional().nullable(),
  descriptionEn: z.string().max(5000).optional().nullable(), descriptionSi: z.string().max(5000).optional().nullable(),
  shortDescriptionEn: z.string().max(1000).optional().nullable(), shortDescriptionSi: z.string().max(1000).optional().nullable(),
  fullDescriptionEn: z.string().max(10000).optional().nullable(), fullDescriptionSi: z.string().max(10000).optional().nullable(),
  category: z.string().max(120).optional().nullable(), coverKey: z.string().max(500).optional().nullable(),
  courseFee: z.number().int().min(0).optional().nullable(), registrationFee: z.number().int().min(0).optional().nullable(),
  durationTextEn: z.string().max(200).optional().nullable(), durationTextSi: z.string().max(200).optional().nullable(),
  ageRange: z.string().max(100).optional().nullable(),
  targetAudienceEn: z.string().max(2000).optional().nullable(), targetAudienceSi: z.string().max(2000).optional().nullable(),
  entryRequirementsEn: z.string().max(2000).optional().nullable(), entryRequirementsSi: z.string().max(2000).optional().nullable(),
  objectivesEn: z.array(z.string().max(300)).max(100).optional().nullable(), objectivesSi: z.array(z.string().max(300)).max(100).optional().nullable(),
  syllabusEn: z.array(z.string().max(300)).max(100).optional().nullable(), syllabusSi: z.array(z.string().max(300)).max(100).optional().nullable(),
  deliveryModes: z.array(z.enum(['PHYSICAL','ONLINE','HYBRID','RECORDED'])).max(4).optional().nullable(),
  association: z.string().max(200).optional().nullable(),
  certificatesApplicable: z.boolean().optional(), assignmentsAvailable: z.boolean().optional(), examinationsAvailable: z.boolean().optional(),
  recordedLessonsAvailable: z.boolean().optional(), enrollmentOpen: z.boolean().optional(), isFeatured: z.boolean().optional(),
  seoTitleEn: z.string().max(180).optional().nullable(), seoTitleSi: z.string().max(180).optional().nullable(),
  seoDescriptionEn: z.string().max(320).optional().nullable(), seoDescriptionSi: z.string().max(320).optional().nullable(),
  status: z.enum(['DRAFT','PUBLISHED','ARCHIVED']).optional(),
  teacherId: uuid.optional().nullable(), subjectId: uuid.optional().nullable(), gradeId: uuid.optional().nullable(),
  isPublished: z.boolean().optional(), isFree: z.boolean().default(false), sequential: z.boolean().default(false), prerequisiteId: uuid.optional().nullable(),
});
const sectionBody = z.object({ titleEn: z.string().trim().min(1).max(200), titleSi: z.string().max(200).optional().nullable(), sortOrder: z.number().int().default(0) });
const lessonBody = z.object({ sectionId: uuid, titleEn: z.string().trim().min(1).max(200), titleSi: z.string().max(200).optional().nullable(), bodyEn: z.string().max(50_000).optional().nullable(), bodySi: z.string().max(50_000).optional().nullable(), sortOrder: z.number().int().default(0), isPreview: z.boolean().default(false), releaseAt: z.coerce.date().optional().nullable(), durationSec: z.number().int().min(0).optional().nullable() });

@ApiTags('lms')
@Controller()
export class LmsController {
  constructor(private db: PrismaService, private access: AccessService) {}

  // ── Authoring (staff/teachers) ──────────────────────────
  /** Teachers manage only courses assigned to them; content managers/admins manage all. */
  private async assertCourseEditor(a: AuthContext, courseId: string) {
    const c = await this.db.course.findUnique({ where: { id: courseId }, select: { id: true, teacherId: true } });
    if (!c) throw Errors.notFound();
    if (!a.permissions.includes('courses.manage')) throw Errors.forbidden();
    if ((a.role === 'TEACHER' || a.role === 'ASSISTANT_TEACHER') && c.teacherId !== a.teacherId) throw Errors.forbidden('NOT_ASSIGNED');
    return c;
  }
  private async courseOfLesson(lessonId: string) {
    const l = await this.db.lesson.findUnique({ where: { id: lessonId }, select: { id: true, videoAssetId: true, section: { select: { courseId: true } } } });
    if (!l) throw Errors.notFound();
    return l;
  }

  @Get('courses/manage') @RequirePermissions('courses.manage')
  async manageList(@Auth() a: AuthContext) {
    const mine = a.role === 'TEACHER' || a.role === 'ASSISTANT_TEACHER' ? { teacherId: a.teacherId ?? '-' } : {};
    return { data: await this.db.course.findMany({ where: mine, include: { teacher: { select: { fullName: true } }, _count: { select: { sections: true } } }, orderBy: { updatedAt: 'desc' } }) };
  }

  @Post('courses') @RequirePermissions('courses.manage')
  async create(@Auth() a: AuthContext, @Body(new ZodPipe(courseBody)) b: z.infer<typeof courseBody>) {
    if (a.role === 'TEACHER' || a.role === 'ASSISTANT_TEACHER') b.teacherId = a.teacherId ?? null; // teachers author their own courses
    try {
      const status = b.status ?? (b.isPublished ? 'PUBLISHED' : 'DRAFT');
      const data: Prisma.CourseUncheckedCreateInput = {
        ...b,
        objectivesEn: b.objectivesEn === undefined ? undefined : b.objectivesEn === null ? Prisma.JsonNull : b.objectivesEn,
        objectivesSi: b.objectivesSi === undefined ? undefined : b.objectivesSi === null ? Prisma.JsonNull : b.objectivesSi,
        syllabusEn: b.syllabusEn === undefined ? undefined : b.syllabusEn === null ? Prisma.JsonNull : b.syllabusEn,
        syllabusSi: b.syllabusSi === undefined ? undefined : b.syllabusSi === null ? Prisma.JsonNull : b.syllabusSi,
        deliveryModes: b.deliveryModes === undefined ? undefined : b.deliveryModes === null ? Prisma.JsonNull : b.deliveryModes,
        status,
        isPublished: status === 'PUBLISHED',
      };
      const c = await this.db.course.create({ data });
      await audit(this.db, a, 'course.created', 'Course', c.id, b);
      return { data: c };
    } catch (e) { if ((e as { code?: string }).code === 'P2002') throw Errors.conflict('SLUG_TAKEN'); throw e; }
  }

  @Patch('courses/:id')
  async update(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(patchOf(courseBody))) b: Partial<z.infer<typeof courseBody>>) {
    await this.assertCourseEditor(a, id);
    if (a.role === 'TEACHER' || a.role === 'ASSISTANT_TEACHER') delete b.teacherId;
    const status = b.status ?? (b.isPublished !== undefined ? (b.isPublished ? 'PUBLISHED' : 'DRAFT') : undefined);
    const data: Prisma.CourseUncheckedUpdateInput = {
      ...b,
      objectivesEn: b.objectivesEn === undefined ? undefined : b.objectivesEn === null ? Prisma.JsonNull : b.objectivesEn,
      objectivesSi: b.objectivesSi === undefined ? undefined : b.objectivesSi === null ? Prisma.JsonNull : b.objectivesSi,
      syllabusEn: b.syllabusEn === undefined ? undefined : b.syllabusEn === null ? Prisma.JsonNull : b.syllabusEn,
      syllabusSi: b.syllabusSi === undefined ? undefined : b.syllabusSi === null ? Prisma.JsonNull : b.syllabusSi,
      deliveryModes: b.deliveryModes === undefined ? undefined : b.deliveryModes === null ? Prisma.JsonNull : b.deliveryModes,
      ...(status ? { status, isPublished: status === 'PUBLISHED' } : {}),
    };
    const c = await this.db.course.update({ where: { id }, data });
    await audit(this.db, a, 'course.updated', 'Course', id, b);
    return { data: c };
  }

  @Get('courses/:id/edit')
  async editView(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.assertCourseEditor(a, id);
    return { data: await this.db.course.findUnique({ where: { id }, include: { teacher: { select: { id: true, fullName: true, fullNameSi: true } }, courseTeachers: { include: { teacher: { select: { id: true, fullName: true, fullNameSi: true } } } }, courseGrades: { include: { grade: { select: { id: true, code: true, nameEn: true, nameSi: true } } } }, sections: { orderBy: { sortOrder: 'asc' }, include: { lessons: { orderBy: { sortOrder: 'asc' }, include: { videoAsset: { select: { id: true, mimeType: true, status: true, sizeBytes: true } } } } } } } }) };
  }

  @Put('courses/:id/teachers')
  async setCourseTeachers(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ teacherIds: z.array(uuid).max(50) }))) b: { teacherIds: string[] }) {
    await this.assertCourseEditor(a, id);
    await this.db.$transaction(async (tx) => {
      await tx.courseTeacher.deleteMany({ where: { courseId: id } });
      if (b.teacherIds.length) await tx.courseTeacher.createMany({ data: b.teacherIds.map((teacherId) => ({ courseId: id, teacherId })) });
    });
    await audit(this.db, a, 'course.teachers_updated', 'Course', id, { teacherIds: b.teacherIds });
    return { data: { teacherIds: b.teacherIds } };
  }

  @Put('courses/:id/grades')
  async setCourseGrades(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ gradeIds: z.array(uuid).max(50) }))) b: { gradeIds: string[] }) {
    await this.assertCourseEditor(a, id);
    await this.db.$transaction(async (tx) => {
      await tx.courseGrade.deleteMany({ where: { courseId: id } });
      if (b.gradeIds.length) await tx.courseGrade.createMany({ data: b.gradeIds.map((gradeId) => ({ courseId: id, gradeId })) });
    });
    await audit(this.db, a, 'course.grades_updated', 'Course', id, { gradeIds: b.gradeIds });
    return { data: { gradeIds: b.gradeIds } };
  }

  @Post('courses/:id/sections')
  async addSection(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(sectionBody)) b: z.infer<typeof sectionBody>) {
    await this.assertCourseEditor(a, id);
    return { data: await this.db.courseSection.create({ data: { ...b, courseId: id } }) };
  }

  @Post('lessons')
  async addLesson(@Auth() a: AuthContext, @Body(new ZodPipe(lessonBody)) b: z.infer<typeof lessonBody>) {
    const s = await this.db.courseSection.findUnique({ where: { id: b.sectionId }, select: { courseId: true } });
    if (!s) throw Errors.notFound();
    await this.assertCourseEditor(a, s.courseId);
    return { data: await this.db.lesson.create({ data: b }) };
  }

  @Patch('lessons/:id')
  async updateLesson(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(patchOf(lessonBody.omit({ sectionId: true })))) b: Record<string, unknown>) {
    const l = await this.courseOfLesson(id);
    await this.assertCourseEditor(a, l.section.courseId);
    return { data: await this.db.lesson.update({ where: { id }, data: b }) };
  }

  @Delete('lessons/:id') @HttpCode(204)
  async deleteLesson(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const l = await this.courseOfLesson(id);
    await this.assertCourseEditor(a, l.section.courseId);
    await this.db.lesson.delete({ where: { id } });
    await audit(this.db, a, 'lesson.deleted', 'Lesson', id);
  }

  /** Video upload into private storage. Only video MIME types; the file is never served statically. */
  @Post('lessons/:id/video')
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({ destination: VIDEO_DIR, filename: (_req, _f, cb) => cb(null, randomToken(18)) }),
    limits: { fileSize: Number(process.env.MAX_VIDEO_BYTES ?? 2 * 1024 ** 3) },
    fileFilter: (_req, f, cb) => cb(null, /^video\/(mp4|webm|quicktime)$/.test(f.mimetype)),
  }))
  async uploadVideo(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file?: Upload) {
    if (!file) throw Errors.badRequest('VIDEO_REQUIRED');
    // Videos are too large for the database store, and a hosted server's local disk is wiped on every deploy.
    // Refuse rather than accept a file that would silently disappear, until durable video storage is configured.
    if (isDeployed() && process.env.DURABLE_VIDEO_DIR !== 'true') { // use /lessons/:id/video/uploads (object storage) instead
      try { unlinkSync(file.path); } catch { /* already gone */ }
      throw new AppError(503, 'VIDEO_STORAGE_NOT_CONFIGURED');
    }
    try {
      const l = await this.courseOfLesson(id);
      await this.assertCourseEditor(a, l.section.courseId);
      const asset = await this.db.$transaction(async (tx) => {
        const v = await tx.videoAsset.create({ data: { storageKey: `videos/${path.basename(file.path)}`, mimeType: file.mimetype, sizeBytes: BigInt(file.size), status: 'READY' } });
        await tx.lesson.update({ where: { id }, data: { videoAssetId: v.id } });
        if (l.videoAssetId) await tx.videoAsset.delete({ where: { id: l.videoAssetId } }).catch(() => undefined);
        return v;
      });
      await audit(this.db, a, 'lesson.video_uploaded', 'Lesson', id, { size: file.size, mime: file.mimetype });
      return { data: { id: asset.id, mimeType: asset.mimeType, sizeBytes: Number(asset.sizeBytes) } };
    } catch (e) { try { unlinkSync(file.path); } catch { /* already gone */ } throw e; }
  }

  // ── Direct-to-storage resumable video uploads (S3-compatible multipart) ──
  // The browser PUTs each part straight to the object store with a short-lived presigned URL, so large videos
  // never pass through Vercel functions or the API, and never touch PostgreSQL.

  @Post('lessons/:id/video/uploads') @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async startVideoUpload(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(z.object({ fileName: z.string().trim().min(1).max(200), size: z.number().int().positive(), mimeType: z.enum(['video/mp4', 'video/webm', 'video/quicktime']) }))) b: { fileName: string; size: number; mimeType: string }) {
    const rs = await resolveStorage(this.db); const store = rs.store;
    if (!store || !rs.verified) throw new AppError(503, 'VIDEO_STORAGE_NOT_CONFIGURED');
    const max = Number(process.env.MAX_VIDEO_BYTES ?? 2 * 1024 ** 3);
    if (b.size > max) throw new AppError(413, 'VIDEO_TOO_LARGE', undefined, { max });
    const l = await this.courseOfLesson(id); await this.assertCourseEditor(a, l.section.courseId);
    const key = `videos/${randomToken(18)}${b.mimeType === 'video/webm' ? '.webm' : b.mimeType === 'video/quicktime' ? '.mov' : '.mp4'}`;
    const uploadId = await store.createMultipart(key, b.mimeType);
    const asset = await this.db.videoAsset.create({ data: { storageKey: key, storage: 's3', mimeType: b.mimeType, sizeBytes: BigInt(b.size), status: 'UPLOADING', uploadId, pendingLessonId: id, uploadedById: a.userId, originalName: b.fileName.slice(0, 200) } });
    await audit(this.db, a, 'lesson.video_upload_started', 'Lesson', id, { assetId: asset.id, size: b.size, mime: b.mimeType });
    return { data: { assetId: asset.id, ...partPlan(b.size) } };
  }

  /** Owner (or a course editor) of an in-progress upload. */
  private async uploading(a: AuthContext, assetId: string) {
    const v = await this.db.videoAsset.findUnique({ where: { id: assetId } });
    if (!v || v.status !== 'UPLOADING' || v.storage !== 's3' || !v.uploadId || !v.pendingLessonId) throw Errors.notFound();
    const l = await this.courseOfLesson(v.pendingLessonId); await this.assertCourseEditor(a, l.section.courseId);
    const store = (await resolveStorage(this.db)).store; if (!store) throw new AppError(503, 'VIDEO_STORAGE_NOT_CONFIGURED');
    return { v: v as typeof v & { uploadId: string; pendingLessonId: string }, store, lesson: l };
  }

  /** Presigned part URLs (1 h) plus the parts already stored, so an interrupted upload resumes where it stopped. */
  @Post('video-uploads/:assetId/parts') @Throttle({ default: { limit: 240, ttl: 60_000 } })
  async signParts(@Auth() a: AuthContext, @Param('assetId', ParseUUIDPipe) assetId: string,
    @Body(new ZodPipe(z.object({ partNumbers: z.array(z.number().int().min(1).max(10_000)).max(100) }))) b: { partNumbers: number[] }) {
    const { v, store } = await this.uploading(a, assetId);
    const { partCount } = partPlan(Number(v.sizeBytes));
    if (b.partNumbers.some((n) => n > partCount)) throw Errors.badRequest('PART_OUT_OF_RANGE');
    const urls = await Promise.all(b.partNumbers.map(async (n) => ({ partNumber: n, url: await store.signPart(v.storageKey, v.uploadId, n) })));
    const done = await store.listParts(v.storageKey, v.uploadId);
    return { data: { urls, uploaded: done.map((p) => ({ partNumber: p.partNumber, etag: p.etag, size: p.size })) } };
  }

  /** Completes the upload, verifies the stored object, then attaches it to the lesson. */
  @Post('video-uploads/:assetId/complete')
  async completeUpload(@Auth() a: AuthContext, @Param('assetId', ParseUUIDPipe) assetId: string) {
    const { v, store } = await this.uploading(a, assetId);
    const { partCount } = partPlan(Number(v.sizeBytes));
    // Trust only the parts the store reports, never client-supplied ETags.
    const parts = await store.listParts(v.storageKey, v.uploadId);
    if (parts.length !== partCount || parts.some((p, i) => p.partNumber !== i + 1)) throw new AppError(409, 'UPLOAD_INCOMPLETE', undefined, { have: parts.length, need: partCount });
    await store.completeMultipart(v.storageKey, v.uploadId, parts);
    const head = await store.head(v.storageKey);
    if (!head || head.size !== Number(v.sizeBytes)) {
      await store.remove(v.storageKey).catch(() => undefined);
      await this.db.videoAsset.update({ where: { id: v.id }, data: { status: 'FAILED', uploadId: null } });
      throw new AppError(422, 'UPLOAD_VERIFY_FAILED');
    }
    const lessonId = v.pendingLessonId;
    const prior = await this.db.lesson.findUnique({ where: { id: lessonId }, select: { videoAsset: { select: { id: true, storage: true, storageKey: true } } } });
    await this.db.$transaction(async (tx) => {
      await tx.videoAsset.update({ where: { id: v.id }, data: { status: 'READY', uploadId: null, pendingLessonId: null } });
      await tx.lesson.update({ where: { id: lessonId }, data: { videoAssetId: v.id } });
      if (prior?.videoAsset) await tx.videoAsset.delete({ where: { id: prior.videoAsset.id } }).catch(() => undefined);
    });
    if (prior?.videoAsset) await this.removeVideoBytes(prior.videoAsset);
    await audit(this.db, a, 'lesson.video_uploaded', 'Lesson', lessonId, { assetId: v.id, size: head.size, storage: 's3' });
    return { data: { id: v.id, mimeType: v.mimeType, sizeBytes: head.size } };
  }

  @Delete('video-uploads/:assetId') @HttpCode(204)
  async abortUpload(@Auth() a: AuthContext, @Param('assetId', ParseUUIDPipe) assetId: string) {
    const { v, store } = await this.uploading(a, assetId);
    await store.abortMultipart(v.storageKey, v.uploadId);
    await this.db.videoAsset.delete({ where: { id: v.id } });
    await audit(this.db, a, 'lesson.video_upload_aborted', 'VideoAsset', v.id);
  }

  private async removeVideoBytes(asset: { storage: string; storageKey: string }) {
    if (asset.storage === 's3') { await (await resolveStorage(this.db)).store?.remove(asset.storageKey).catch(() => undefined); return; }
    const file = path.join(STORAGE_DIR, asset.storageKey); if (file.startsWith(STORAGE_DIR + path.sep)) try { unlinkSync(file); } catch { /* already absent */ }
  }

  @Get('media/manage') @RequirePermissions('cms.manage')
  async manageMedia() {
    const assets = await this.db.videoAsset.findMany({ orderBy: { createdAt: 'desc' }, select: { id: true, mimeType: true, sizeBytes: true, status: true, createdAt: true, lesson: { select: { titleEn: true, section: { select: { titleEn: true, course: { select: { titleEn: true, slug: true } } } } } } } });
    return { data: assets.map((a) => ({ ...a, sizeBytes: a.sizeBytes == null ? null : Number(a.sizeBytes) })) };
  }

  @Delete('media/:id') @HttpCode(204) @RequirePermissions('cms.manage')
  async deleteMedia(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const asset = await this.db.videoAsset.findUnique({ where: { id }, select: { id: true, storageKey: true, storage: true, uploadId: true } });
    if (!asset) throw Errors.notFound();
    if (asset.uploadId) await (await resolveStorage(this.db)).store?.abortMultipart(asset.storageKey, asset.uploadId).catch(() => undefined);
    await this.db.$transaction(async (tx) => {
      await tx.lesson.updateMany({ where: { videoAssetId: id }, data: { videoAssetId: null } });
      await tx.videoAsset.delete({ where: { id } });
    });
    await this.removeVideoBytes(asset);
    await audit(this.db, a, 'media.deleted', 'VideoAsset', id);
  }

  private assertResourceEditor(a: AuthContext, r: { createdById: string; lesson: { section: { course: { teacherId: string | null } } } | null }) {
    if (!isTeacher(a) || r.createdById === a.userId) return;
    if (!a.teacherId || r.lesson?.section.course.teacherId !== a.teacherId) throw Errors.forbidden('NOT_ASSIGNED');
  }

  @Get('resources/manage') @RequirePermissions('resources.manage')
  async manageResources(@Auth() a: AuthContext) {
    // Teachers see what they uploaded and what belongs to their own courses; content managers see everything.
    const where = isTeacher(a) ? { OR: [{ createdById: a.userId }, { lesson: { section: { course: { teacherId: a.teacherId ?? '-' } } } }] } : {};
    return { data: await this.db.learningResource.findMany({ where, orderBy: { createdAt: 'desc' }, select: { id: true, titleEn: true, titleSi: true, category: true, mimeType: true, sizeBytes: true, createdAt: true, lesson: { select: { id: true, titleEn: true, section: { select: { course: { select: { titleEn: true } } } } } } } }) };
  }

  @Post('resources') @RequirePermissions('resources.manage')
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({ destination: RESOURCE_DIR, filename: (_req, _f, cb) => cb(null, randomToken(18)) }),
    limits: { fileSize: Number(process.env.MAX_RESOURCE_BYTES ?? 10 * 1024 * 1024) },
    fileFilter: (_req, f, cb) => cb(null, RESOURCE_MIME.test(f.mimetype)),
  }))
  async uploadResource(@Auth() a: AuthContext, @Body(new ZodPipe(z.object({ titleEn: z.string().trim().min(1).max(200), titleSi: z.string().max(200).optional().nullable(), category: z.string().trim().max(60).optional().nullable(), lessonId: uuid.optional().nullable() }))) b: { titleEn: string; titleSi?: string | null; category?: string | null; lessonId?: string | null }, @UploadedFile() file?: Upload) {
    if (!file) throw Errors.badRequest('RESOURCE_FILE_REQUIRED');
    try {
      if (b.lessonId) { const lesson = await this.courseOfLesson(b.lessonId); await this.assertCourseEditor(a, lesson.section.courseId); }
      const storageKey = `resources/${path.basename(file.path)}`;
      await persistFile(this.db, storageKey, file);
      const row = await this.db.learningResource.create({ data: { titleEn: b.titleEn, titleSi: b.titleSi ?? null, category: b.category ?? null, lessonId: b.lessonId ?? null, storageKey, mimeType: file.mimetype, sizeBytes: file.size, createdById: a.userId } });
      await audit(this.db, a, 'resource.uploaded', 'LearningResource', row.id, { size: file.size, mime: file.mimetype });
      return { data: { id: row.id, titleEn: row.titleEn, mimeType: row.mimeType, sizeBytes: row.sizeBytes } };
    } catch (e) { try { unlinkSync(file.path); } catch { /* already gone */ } throw e; }
  }

  @Delete('resources/:id') @HttpCode(204) @RequirePermissions('resources.manage')
  async deleteResource(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const row = await this.db.learningResource.findUnique({ where: { id }, include: { lesson: { select: { section: { select: { course: { select: { teacherId: true } } } } } } } }); if (!row) throw Errors.notFound();
    this.assertResourceEditor(a, row);
    await this.db.learningResource.delete({ where: { id } });
    await removeStoredFile(this.db, row.storageKey);
    const file = path.join(STORAGE_DIR, row.storageKey); if (file.startsWith(STORAGE_DIR + path.sep)) try { unlinkSync(file); } catch { /* already absent */ }
    await audit(this.db, a, 'resource.deleted', 'LearningResource', id);
  }

  @Get('resources/:id/download')
  async downloadResource(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const row = await this.db.learningResource.findUnique({ where: { id }, include: { lesson: { include: { section: { include: { course: true } } } } } }); if (!row) throw Errors.notFound();
    if (a.permissions.includes('resources.manage')) this.assertResourceEditor(a, row);
    else {
      if (!row.lesson) throw Errors.forbidden();
      const sid = await this.learner(a);
      if (!(await this.entitled(sid, row.lesson.section.course))) throw Errors.forbidden('NO_ACCESS');
    }
    await sendStored(this.db, res, row.storageKey, row.titleEn, row.mimeType);
  }

  @Post('courses/:id/images/:kind')
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({ destination: COURSE_DIR, filename: (_req, file, cb) => {
      const ext = file.mimetype === 'image/png' ? 'png' : file.mimetype === 'image/webp' ? 'webp' : 'jpg';
      cb(null, `${randomToken(18)}.${ext}`);
    } }),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => cb(null, /^image\/(png|jpeg|webp)$/.test(file.mimetype)),
  }))
  async uploadCourseImage(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Param('kind') kind: 'thumbnail' | 'cover', @UploadedFile() file?: Upload) {
    await this.assertCourseEditor(a, id);
    if (!file || !['thumbnail','cover'].includes(kind)) throw Errors.badRequest('IMAGE_REQUIRED');
    const storageKey = `course-images/${path.basename(file.path)}`;
    try {
      await persistFile(this.db, storageKey, file);
      await this.db.course.update({ where: { id }, data: kind === 'thumbnail' ? { thumbnailKey: storageKey } : { coverKey: storageKey } });
      await audit(this.db, a, `course.${kind}_uploaded`, 'Course', id, { mime: file.mimetype, size: file.size });
      return { data: { kind, storageKey } };
    } catch (error) {
      try { unlinkSync(file.path); } catch { /* already gone */ }
      throw error;
    }
  }

  // ── Learner side ────────────────────────────────────────
  @Public() @Get('public/courses')
  async catalog() {
    return { data: await this.db.course.findMany({
      where: { isPublished: true, status: 'PUBLISHED' },
      select: {
        id: true, slug: true, titleEn: true, titleSi: true, category: true,
        descriptionEn: true, descriptionSi: true, shortDescriptionEn: true, shortDescriptionSi: true,
        fullDescriptionEn: true, fullDescriptionSi: true, thumbnailKey: true, coverKey: true,
        courseFee: true, registrationFee: true, durationTextEn: true, durationTextSi: true,
        ageRange: true, targetAudienceEn: true, targetAudienceSi: true,
        entryRequirementsEn: true, entryRequirementsSi: true, objectivesEn: true, objectivesSi: true,
        syllabusEn: true, syllabusSi: true, deliveryModes: true, association: true,
        certificatesApplicable: true, assignmentsAvailable: true, examinationsAvailable: true,
        recordedLessonsAvailable: true, enrollmentOpen: true, isFeatured: true,
        seoTitleEn: true, seoTitleSi: true, seoDescriptionEn: true, seoDescriptionSi: true,
        isFree: true,
        teacher: { select: { fullName: true, fullNameSi: true } },
        courseTeachers: { include: { teacher: { select: { id: true, fullName: true, fullNameSi: true } } } },
        courseGrades: { include: { grade: { select: { id: true, code: true, nameEn: true, nameSi: true } } } },
        subject: { select: { nameEn: true, nameSi: true } },
        grade: { select: { nameEn: true, nameSi: true } },
        packageItems: { where: { package: { isActive: true } }, select: { package: { select: { id: true, nameEn: true, nameSi: true, price: true, type: true, durationDays: true } } } },
      },
      orderBy: [{ isFeatured: 'desc' }, { titleEn: 'asc' }],
    }) };
  }

  @Public() @Get('public/courses/:slug')
  async publicCourse(@Param('slug') slug: string) {
    const course = await this.db.course.findFirst({
      where: { slug, isPublished: true, status: 'PUBLISHED' },
      include: {
        teacher: { select: { id: true, fullName: true, fullNameSi: true, bio: true, bioSi: true } },
        courseTeachers: { include: { teacher: { select: { id: true, fullName: true, fullNameSi: true, bio: true, bioSi: true } } } },
        courseGrades: { include: { grade: { select: { id: true, code: true, nameEn: true, nameSi: true } } } },
        subject: { select: { id: true, nameEn: true, nameSi: true } },
        grade: { select: { id: true, nameEn: true, nameSi: true } },
        sections: { orderBy: { sortOrder: 'asc' }, select: { id: true, titleEn: true, titleSi: true, sortOrder: true, lessons: { orderBy: { sortOrder: 'asc' }, select: { id: true, titleEn: true, titleSi: true, isPreview: true } } } },
      },
    });
    if (!course) throw Errors.notFound();
    return { data: course };
  }

  @Public() @Get('public/courses/:slug/image/:kind')
  async publicCourseImage(@Param('slug') slug: string, @Param('kind') kind: 'thumbnail' | 'cover', @Res() res: Response) {
    if (!['thumbnail','cover'].includes(kind)) throw Errors.notFound();
    const course = await this.db.course.findFirst({ where: { slug, isPublished: true, status: 'PUBLISHED' }, select: kind === 'thumbnail' ? { thumbnailKey: true } : { coverKey: true } });
    const key = kind === 'thumbnail' ? (course as { thumbnailKey?: string | null } | null)?.thumbnailKey : (course as { coverKey?: string | null } | null)?.coverKey;
    if (!course || !key) throw Errors.notFound();
    const ext = path.extname(key).toLowerCase();
    await sendStored(this.db, res, key, `course-${kind}${ext}`, ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg', { inline: true, cache: 'public, max-age=300' });
  }

  /** Has this student got access to the course right now? */
  private async entitled(studentId: string, course: { id: string; isFree: boolean }) {
    if (course.isFree) return true;
    const now = new Date();
    return (await this.db.accessEntitlement.count({ where: { studentId, courseId: course.id, revokedAt: null, validFrom: { lte: now }, OR: [{ validUntil: null }, { validUntil: { gt: now } }] } })) > 0;
  }
  /** STUDENT acts for themselves; PARENT may view a linked child's course progress (read-only). */
  private async learner(a: AuthContext, studentId?: string) {
    const id = a.role === 'STUDENT' ? a.studentId : studentId;
    if (!id) throw Errors.badRequest('STUDENT_REQUIRED');
    await this.access.assertStudent(a, id, 'view');
    return id;
  }

  @Get('me/courses')
  async myCourses(@Auth() a: AuthContext, @Query('studentId') studentId?: string) {
    const sid = await this.learner(a, studentId);
    const now = new Date();
    const ents = await this.db.accessEntitlement.findMany({ where: { studentId: sid, revokedAt: null, OR: [{ validUntil: null }, { validUntil: { gt: now } }] }, select: { courseId: true, validUntil: true } });
    const ids = [...new Set(ents.map((e) => e.courseId))];
    const courses = await this.db.course.findMany({ where: { isPublished: true, OR: [{ id: { in: ids } }, { isFree: true }] }, select: { id: true, slug: true, titleEn: true, titleSi: true, isFree: true, sections: { select: { lessons: { select: { id: true } } } } } });
    const done = await this.db.lessonProgress.findMany({ where: { studentId: sid, completedAt: { not: null } }, select: { lessonId: true } });
    const doneSet = new Set(done.map((d) => d.lessonId));
    return {
      data: courses.map(({ sections, ...c }) => {
        const lessons = sections.flatMap((s) => s.lessons.map((l) => l.id));
        return { ...c, lessons: lessons.length, completed: lessons.filter((l) => doneSet.has(l)).length, validUntil: ents.filter((e) => e.courseId === c.id).map((e) => e.validUntil).sort().at(-1) ?? null };
      }),
    };
  }

  /** Course outline with per-lesson lock state. Lesson bodies and videos are only returned by GET lessons/:id. */
  @Get('courses/:slug/learn')
  async outline(@Auth() a: AuthContext, @Param('slug') slug: string, @Query('studentId') studentId?: string) {
    const sid = await this.learner(a, studentId);
    const c = await this.db.course.findFirst({ where: { slug, isPublished: true }, include: { sections: { orderBy: { sortOrder: 'asc' }, include: { lessons: { orderBy: { sortOrder: 'asc' }, select: { id: true, titleEn: true, titleSi: true, isPreview: true, releaseAt: true, durationSec: true, videoAssetId: true } } } } } });
    if (!c) throw Errors.notFound();
    const has = await this.entitled(sid, c);
    const prog = await this.db.lessonProgress.findMany({ where: { studentId: sid, lesson: { section: { courseId: c.id } } }, select: { lessonId: true, positionSec: true, completedAt: true } });
    const pm = new Map(prog.map((p) => [p.lessonId, p]));
    const now = new Date(); let prevDone = true;
    const sections = c.sections.map((s) => ({
      id: s.id, titleEn: s.titleEn, titleSi: s.titleSi,
      lessons: s.lessons.map((l) => {
        const p = pm.get(l.id);
        const lock = !has && !l.isPreview ? 'NO_ACCESS' : l.releaseAt && l.releaseAt > now ? 'NOT_RELEASED' : c.sequential && !prevDone && !l.isPreview ? 'SEQUENTIAL' : null;
        prevDone = !!p?.completedAt;
        return { id: l.id, titleEn: l.titleEn, titleSi: l.titleSi, isPreview: l.isPreview, releaseAt: l.releaseAt, durationSec: l.durationSec, hasVideo: !!l.videoAssetId, lock, positionSec: p?.positionSec ?? 0, completed: !!p?.completedAt };
      }),
    }));
    const cert = await this.db.certificate.findFirst({ where: { studentId: sid, courseId: c.id, revokedAt: null }, select: { number: true, verifyCode: true } });
    return { data: { id: c.id, slug: c.slug, titleEn: c.titleEn, titleSi: c.titleSi, descriptionEn: c.descriptionEn, descriptionSi: c.descriptionSi, entitled: has, sections, certificate: cert } };
  }

  @Get('lessons/:id')
  async lesson(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Query('studentId') studentId?: string) {
    const sid = await this.learner(a, studentId);
    const l = await this.db.lesson.findUnique({ where: { id }, include: { section: { include: { course: true } }, resources: true } });
    if (!l || !l.section.course.isPublished) throw Errors.notFound();
    const c = l.section.course;
    if (!l.isPreview && !(await this.entitled(sid, c))) throw Errors.forbidden('NO_ACCESS');
    if (l.releaseAt && l.releaseAt > new Date()) throw Errors.forbidden('NOT_RELEASED');
    if (c.sequential && !l.isPreview) {
      const all = await this.db.lesson.findMany({ where: { section: { courseId: c.id } }, orderBy: [{ section: { sortOrder: 'asc' } }, { sortOrder: 'asc' }], select: { id: true } });
      const idx = all.findIndex((x) => x.id === id);
      if (idx > 0) {
        const prev = await this.db.lessonProgress.findUnique({ where: { studentId_lessonId: { studentId: sid, lessonId: all[idx - 1].id } } });
        if (!prev?.completedAt) throw Errors.forbidden('SEQUENTIAL');
      }
    }
    const p = await this.db.lessonProgress.findUnique({ where: { studentId_lessonId: { studentId: sid, lessonId: id } } });
    return { data: { id: l.id, titleEn: l.titleEn, titleSi: l.titleSi, bodyEn: l.bodyEn, bodySi: l.bodySi, durationSec: l.durationSec, courseSlug: c.slug, videoUrl: l.videoAssetId ? `/api/v1/media/stream/${signStream(l.videoAssetId, a.userId)}` : null, resources: l.resources.map((r) => ({ id: r.id, titleEn: r.titleEn, titleSi: r.titleSi, category: r.category, mimeType: r.mimeType, sizeBytes: r.sizeBytes, downloadUrl: `/api/v1/resources/${r.id}/download` })), positionSec: p?.positionSec ?? 0, completed: !!p?.completedAt } };
  }

  /** Only the student records progress; completing every lesson issues a completion certificate once. */
  @Put('lessons/:id/progress')
  async progress(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ positionSec: z.number().int().min(0).max(86_400), completed: z.boolean().default(false) }))) b: { positionSec: number; completed: boolean }) {
    if (a.role !== 'STUDENT' || !a.studentId) throw Errors.forbidden();
    const sid = a.studentId;
    await this.lesson(a, id); // same access rules as viewing
    const l = await this.courseOfLesson(id);
    const now = new Date();
    const existing = await this.db.lessonProgress.findUnique({ where: { studentId_lessonId: { studentId: sid, lessonId: id } } });
    await this.db.lessonProgress.upsert({ where: { studentId_lessonId: { studentId: sid, lessonId: id } }, create: { studentId: sid, lessonId: id, positionSec: b.positionSec, completedAt: b.completed ? now : null }, update: { positionSec: b.positionSec, ...(b.completed && !existing?.completedAt ? { completedAt: now } : {}) } });
    let certificate = null;
    if (b.completed) {
      const courseId = l.section.courseId;
      const [total, done] = await Promise.all([
        this.db.lesson.count({ where: { section: { courseId } } }),
        this.db.lessonProgress.count({ where: { studentId: sid, completedAt: { not: null }, lesson: { section: { courseId } } } }),
      ]);
      if (total > 0 && done >= total) certificate = await this.issueCompletion(sid, courseId);
    }
    return { data: { ok: true, certificate } };
  }

  private async issueCompletion(studentId: string, courseId: string) {
    const prior = await this.db.certificate.findFirst({ where: { studentId, courseId, type: 'COURSE_COMPLETION', revokedAt: null } });
    if (prior) return { number: prior.number, verifyCode: prior.verifyCode };
    const course = await this.db.course.findUniqueOrThrow({ where: { id: courseId }, select: { titleEn: true, titleSi: true } });
    const student = await this.db.student.findUniqueOrThrow({ where: { id: studentId }, select: { userId: true } });
    return this.db.$transaction(async (tx) => {
      const number = await nextDocumentNumber(tx, 'CERT', 'CERT-{YYYY}-{SEQ6}');
      const c = await tx.certificate.create({ data: { number, verifyCode: randomToken(9), studentId, courseId, type: 'COURSE_COMPLETION', titleEn: course.titleEn, titleSi: course.titleSi, issuedById: student.userId ?? studentId } });
      await emit(tx, 'certificate.issued', { certificateId: c.id, studentId }, `certificate.issued:${c.id}`);
      return { number: c.number, verifyCode: c.verifyCode };
    });
  }

  /** Signed, expiring, Range-capable video stream. The signature names the viewer for audit and leak tracing. */
  @Public() @Throttle({ default: { limit: 600, ttl: 60_000 } }) @Get('media/stream/:token')
  async stream(@Param('token') token: string, @Req() req: Request, @Res() res: Response) {
    const v = verifyStream(token);
    if (!v) throw Errors.forbidden('LINK_EXPIRED');
    const asset = await this.db.videoAsset.findUnique({ where: { id: v.assetId } });
    if (!asset || asset.status !== 'READY') throw Errors.notFound();
    if (asset.storage === 's3') {
      // Private object: a 2-minute presigned URL. The object store serves HTTP Range requests itself, so seeking
      // works and the video bytes never pass through the API or Vercel.
      const store = (await resolveStorage(this.db)).store; if (!store) throw Errors.notFound();
      res.set('Cache-Control', 'private, no-store').redirect(302, await store.signGet(asset.storageKey, { expiresSec: 120, contentType: asset.mimeType }));
      return;
    }
    const file = path.join(STORAGE_DIR, asset.storageKey);
    if (!file.startsWith(STORAGE_DIR + path.sep)) throw Errors.notFound();
    const size = statSync(file).size;
    const headers = { 'Content-Type': asset.mimeType, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff' };
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (m && (m[1] || m[2])) {
      const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      if (start >= size || start > end) { res.status(416).set('Content-Range', `bytes */${size}`).end(); return; }
      res.status(206).set({ ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) });
      createReadStream(file, { start, end }).pipe(res);
    } else {
      res.status(200).set({ ...headers, 'Content-Length': String(size) });
      createReadStream(file).pipe(res);
    }
  }

  // ── Certificates ────────────────────────────────────────
  @Public() @Throttle({ default: { limit: 30, ttl: 60_000 } }) @Get('public/certificates/:code')
  async verify(@Param('code') code: string) {
    const c = await this.db.certificate.findUnique({ where: { verifyCode: code }, include: { student: { select: { fullNameEn: true, fullNameSi: true } } } });
    if (!c) throw Errors.notFound();
    // Only what is printed on the certificate itself is disclosed.
    return { data: { number: c.number, type: c.type, titleEn: c.titleEn, titleSi: c.titleSi, issuedAt: c.issuedAt, studentName: c.student.fullNameEn, studentNameSi: c.student.fullNameSi, valid: !c.revokedAt, revokedAt: c.revokedAt } };
  }

  @Get('students/:id/certificates')
  async certificates(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.access.assertStudent(a, id, 'view');
    return { data: await this.db.certificate.findMany({ where: { studentId: id }, select: { id: true, number: true, verifyCode: true, type: true, titleEn: true, titleSi: true, issuedAt: true, revokedAt: true }, orderBy: { issuedAt: 'desc' } }) };
  }

  @Post('certificates/:id/revoke') @HttpCode(200) @RequirePermissions('certificates.revoke')
  async revoke(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ reason: z.string().trim().min(5).max(300) }))) b: { reason: string }) {
    const cur = await this.db.certificate.findUnique({ where: { id }, select: { revokedAt: true, student: { select: { branchId: true } } } });
    if (!cur) throw Errors.notFound();
    assertBranch(a, cur.student.branchId);
    if (cur.revokedAt) throw Errors.conflict('ALREADY_REVOKED');
    const c = await this.db.certificate.update({ where: { id }, data: { revokedAt: new Date(), revokeReason: b.reason } });
    await audit(this.db, a, 'certificate.revoked', 'Certificate', id, b);
    return { data: { id: c.id, revokedAt: c.revokedAt } };
  }
}
