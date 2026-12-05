import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { diskStorage } from 'multer';
import { createReadStream, mkdirSync, statSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { Auth, AuthContext, Errors, assertBranch, PrismaService, Public, RequirePermissions, ZodPipe, audit, emit, hmac, nextDocumentNumber, randomToken, safeEqual } from '../../common/core';
import { AccessService } from '../../common/access.service';

const uuid = z.string().uuid();
export const STORAGE_DIR = path.resolve(process.env.STORAGE_DIR ?? path.join(__dirname, '../../../../../storage'));
const VIDEO_DIR = path.join(STORAGE_DIR, 'videos');
mkdirSync(VIDEO_DIR, { recursive: true });
const MEDIA_SECRET = () => process.env.MEDIA_SIGNING_SECRET ?? process.env.QR_SIGNING_SECRET ?? 'dev-only';
const STREAM_TTL = 15 * 60; // seconds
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
  teacherId: uuid.optional().nullable(), subjectId: uuid.optional().nullable(), gradeId: uuid.optional().nullable(),
  isPublished: z.boolean().default(false), isFree: z.boolean().default(false), sequential: z.boolean().default(false), prerequisiteId: uuid.optional().nullable(),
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
      const c = await this.db.course.create({ data: b });
      await audit(this.db, a, 'course.created', 'Course', c.id, b);
      return { data: c };
    } catch (e) { if ((e as { code?: string }).code === 'P2002') throw Errors.conflict('SLUG_TAKEN'); throw e; }
  }

  @Patch('courses/:id')
  async update(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(courseBody.partial())) b: Partial<z.infer<typeof courseBody>>) {
    await this.assertCourseEditor(a, id);
    if (a.role === 'TEACHER' || a.role === 'ASSISTANT_TEACHER') delete b.teacherId;
    const c = await this.db.course.update({ where: { id }, data: b });
    await audit(this.db, a, 'course.updated', 'Course', id, b);
    return { data: c };
  }

  @Get('courses/:id/edit')
  async editView(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.assertCourseEditor(a, id);
    return { data: await this.db.course.findUnique({ where: { id }, include: { sections: { orderBy: { sortOrder: 'asc' }, include: { lessons: { orderBy: { sortOrder: 'asc' }, include: { videoAsset: { select: { id: true, mimeType: true, status: true, sizeBytes: true } } } } } } } }) };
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
  async updateLesson(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(lessonBody.omit({ sectionId: true }).partial())) b: Record<string, unknown>) {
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

  // ── Learner side ────────────────────────────────────────
  @Public() @Get('public/courses')
  async catalog() {
    return { data: await this.db.course.findMany({ where: { isPublished: true }, select: { id: true, slug: true, titleEn: true, titleSi: true, descriptionEn: true, descriptionSi: true, isFree: true, teacher: { select: { fullName: true, fullNameSi: true } }, subject: { select: { nameEn: true, nameSi: true } }, grade: { select: { nameEn: true, nameSi: true } }, packageItems: { where: { package: { isActive: true } }, select: { package: { select: { id: true, nameEn: true, nameSi: true, price: true, type: true, durationDays: true } } } } }, orderBy: { titleEn: 'asc' } }) };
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
    return { data: { id: l.id, titleEn: l.titleEn, titleSi: l.titleSi, bodyEn: l.bodyEn, bodySi: l.bodySi, durationSec: l.durationSec, courseSlug: c.slug, videoUrl: l.videoAssetId ? `/api/v1/media/stream/${signStream(l.videoAssetId, a.userId)}` : null, positionSec: p?.positionSec ?? 0, completed: !!p?.completedAt } };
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
