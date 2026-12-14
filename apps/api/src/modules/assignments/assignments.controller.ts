import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { Auth, AuthContext, Errors, PrismaService, ZodPipe, patchOf, audit, emit } from '../../common/core';
import { AccessService } from '../../common/access.service';
import { persistFile, sendStored } from '../../common/stored';
import { Upload, acceptUpload, discard, privateUpload, safeName, mimeOf } from '../../common/files';

const uuid = z.string().uuid();
const MAX = Number(process.env.MAX_UPLOAD_BYTES ?? 10 * 1024 * 1024);
const body = z.object({
  classId: uuid, titleEn: z.string().trim().min(2).max(200), titleSi: z.string().max(200).optional().nullable(), instructions: z.string().max(10_000).optional().nullable(),
  dueAt: z.coerce.date(), maxMarks: z.number().int().min(1).max(1000).default(100), allowResubmit: z.boolean().default(false), studentIds: z.array(uuid).max(500).default([]),
});

@ApiTags('assignments')
@Controller()
export class AssignmentsController {
  constructor(private db: PrismaService, private access: AccessService) {}

  private async staff(a: AuthContext, id: string) {
    const x = await this.db.assignment.findUnique({ where: { id } });
    if (!x) throw Errors.notFound();
    await this.access.assertClass(a, x.classId, 'assignments.manage');
    return x;
  }
  /** Is this assignment given to this student (class enrolment + optional individual allocation)? */
  private async assigned(studentId: string, x: { classId: string; studentIds: string[] }) {
    if (x.studentIds.length && !x.studentIds.includes(studentId)) return false;
    return (await this.db.enrollment.count({ where: { studentId, classId: x.classId, status: { in: ['ACTIVE', 'COMPLETED'] } } })) > 0;
  }
  private async learner(a: AuthContext, id: string, studentId?: string) {
    const sid = a.role === 'STUDENT' ? a.studentId : studentId;
    if (!sid) throw Errors.badRequest('STUDENT_REQUIRED');
    await this.access.assertStudent(a, sid, 'view');
    const x = await this.db.assignment.findUnique({ where: { id } });
    if (!x || !(await this.assigned(sid, x))) throw Errors.notFound();
    return { sid, x };
  }

  // ── Teacher ─────────────────────────────────────────────
  @Post('assignments')
  async create(@Auth() a: AuthContext, @Body(new ZodPipe(body)) b: z.infer<typeof body>) {
    await this.access.assertClass(a, b.classId, 'assignments.manage');
    if (b.studentIds.length) {
      const n = await this.db.enrollment.count({ where: { classId: b.classId, studentId: { in: b.studentIds }, status: 'ACTIVE' } });
      if (n !== new Set(b.studentIds).size) throw Errors.badRequest('STUDENT_NOT_IN_CLASS');
    }
    const x = await this.db.$transaction(async (tx) => {
      const r = await tx.assignment.create({ data: { ...b, createdById: a.userId } });
      await emit(tx, 'assignment.created', { assignmentId: r.id }, `assignment.created:${r.id}`);
      return r;
    });
    await audit(this.db, a, 'assignment.created', 'Assignment', x.id, { classId: b.classId, dueAt: b.dueAt });
    return { data: x };
  }

  @Patch('assignments/:id')
  async update(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(patchOf(body.omit({ classId: true })))) b: Partial<z.infer<typeof body>>) {
    await this.staff(a, id);
    return { data: await this.db.assignment.update({ where: { id }, data: b }) };
  }

  @Post('assignments/:id/attachment')
  @UseInterceptors(FileInterceptor('file', privateUpload('assignments', MAX)))
  async attach(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file?: Upload) {
    try { await this.staff(a, id); } catch (e) { discard(file); throw e; }
    const key = acceptUpload(file, 'assignments');
    await persistFile(this.db, key, file!);
    await this.db.assignment.update({ where: { id }, data: { attachmentKey: key, attachmentName: safeName(file!.originalname) } });
    return { data: { name: safeName(file!.originalname), size: file!.size } };
  }

  @Get('assignments')
  async list(@Auth() a: AuthContext, @Query('classId') classId?: string) {
    if (!a.permissions.includes('assignments.manage')) throw Errors.forbidden();
    const teacher = a.role === 'TEACHER' || a.role === 'ASSISTANT_TEACHER' ? { class: { teachers: { some: { teacherId: a.teacherId ?? '-' } } } } : a.branchIds ? { class: { branchId: { in: a.branchIds } } } : {};
    return { data: await this.db.assignment.findMany({ where: { ...teacher, ...(classId ? { classId } : {}) }, include: { class: { select: { nameEn: true, nameSi: true } }, _count: { select: { submissions: { where: { status: { in: ['SUBMITTED', 'MARKED', 'RETURNED'] } } } } } }, orderBy: { dueAt: 'desc' }, take: 200 }) };
  }

  @Get('assignments/:id/submissions')
  async submissions(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.staff(a, id);
    return { data: await this.db.submission.findMany({ where: { assignmentId: id, status: { not: 'DRAFT' } }, include: { student: { select: { studentNo: true, fullNameEn: true, fullNameSi: true } } }, orderBy: { submittedAt: 'asc' } }) };
  }

  @Put('submissions/:id/mark')
  async mark(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ marks: z.number().int().min(0), feedback: z.string().max(5000).optional().nullable(), returnForRevision: z.boolean().default(false) }))) b: { marks: number; feedback?: string | null; returnForRevision: boolean }) {
    const s = await this.db.submission.findUnique({ where: { id }, include: { assignment: true } });
    if (!s) throw Errors.notFound();
    await this.access.assertClass(a, s.assignment.classId, 'assignments.manage');
    if (s.status === 'DRAFT') throw Errors.conflict('NOT_SUBMITTED');
    if (b.marks > s.assignment.maxMarks) throw Errors.badRequest('MARKS_EXCEED_MAX');
    const r = await this.db.submission.update({ where: { id }, data: { marks: b.marks, feedback: b.feedback ?? null, markedById: a.userId, markedAt: new Date(), status: b.returnForRevision ? 'RETURNED' : 'MARKED' } });
    await audit(this.db, a, 'submission.marked', 'Submission', id, { marks: b.marks, returned: b.returnForRevision });
    return { data: r };
  }

  @Post('assignments/:id/publish') @HttpCode(200)
  async publish(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const x = await this.staff(a, id);
    const r = await this.db.$transaction(async (tx) => {
      const subs = await tx.submission.findMany({ where: { assignmentId: id, status: { in: ['MARKED', 'RETURNED'] } }, select: { studentId: true, version: true } });
      await tx.assignment.update({ where: { id }, data: { resultsPublished: true } });
      // Publishing again tells only students not told yet. A revised submission has its own key; version 1 keeps the plain one.
      const { count } = await tx.outboxEvent.createMany({
        data: subs.map((s) => ({
          type: 'assignment.marked', payload: { assignmentId: id, studentId: s.studentId, version: s.version, title: x.titleEn, titleSi: x.titleSi ?? x.titleEn },
          dedupeKey: `assignment.marked:${id}:${s.studentId}${s.version > 1 ? `:${s.version}` : ''}`,
        })),
        skipDuplicates: true,
      });
      return { published: subs.length, notified: count };
    });
    await audit(this.db, a, 'assignment.results_published', 'Assignment', id, { students: r.published, notified: r.notified });
    return { data: r };
  }

  // ── Student / parent ────────────────────────────────────
  @Get('me/assignments')
  async mine(@Auth() a: AuthContext, @Query('studentId') studentId?: string) {
    const sid = a.role === 'STUDENT' ? a.studentId : studentId;
    if (!sid) throw Errors.badRequest('STUDENT_REQUIRED');
    await this.access.assertStudent(a, sid, 'view');
    // A parent link may allow the work but not the marks.
    const results = a.role !== 'PARENT' || (await this.access.assertStudent(a, sid, 'results').then(() => true, () => false));
    const rows = await this.db.assignment.findMany({
      where: { class: { enrollments: { some: { studentId: sid, status: { in: ['ACTIVE', 'COMPLETED'] } } } }, OR: [{ studentIds: { isEmpty: true } }, { studentIds: { has: sid } }] },
      include: { class: { select: { nameEn: true, nameSi: true } }, submissions: { where: { studentId: sid } } }, orderBy: { dueAt: 'asc' }, take: 200,
    });
    return { data: rows.map(({ submissions, attachmentKey, studentIds, ...x }) => {
      const s = submissions[0];
      return { ...x, hasAttachment: !!attachmentKey, submission: s ? { id: s.id, status: s.status, submittedAt: s.submittedAt, fileName: s.fileName, version: s.version, text: s.text, marks: results && x.resultsPublished ? s.marks : null, feedback: results && (x.resultsPublished || s.status === 'RETURNED') ? s.feedback : null } : null, overdue: !s?.submittedAt && x.dueAt < new Date() };
    }) };
  }

  @Get('assignments/:id/attachment')
  async attachment(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response, @Query('studentId') studentId?: string) {
    const x = await this.db.assignment.findUnique({ where: { id } });
    if (!x?.attachmentKey) throw Errors.notFound();
    if (a.role === 'STUDENT' || a.role === 'PARENT') await this.learner(a, id, studentId);
    else await this.access.assertClass(a, x.classId, 'classes.read');
    await sendStored(this.db, res, x.attachmentKey, x.attachmentName ?? 'attachment', mimeOf(x.attachmentName ?? ''));
  }

  private async editable(sid: string, x: { id: string; dueAt: Date; allowResubmit: boolean }) {
    const s = await this.db.submission.findUnique({ where: { assignmentId_studentId: { assignmentId: x.id, studentId: sid } } });
    if (x.dueAt < new Date() && s?.status !== 'RETURNED') throw Errors.conflict('DEADLINE_PASSED');
    if (s && s.status === 'MARKED') throw Errors.conflict('ALREADY_MARKED');
    if (s && s.status === 'SUBMITTED' && !x.allowResubmit) throw Errors.conflict('ALREADY_SUBMITTED');
    return s;
  }

  @Put('assignments/:id/submission')
  async draft(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ text: z.string().max(50_000).nullable() }))) b: { text: string | null }) {
    if (a.role !== 'STUDENT') throw Errors.forbidden();
    const { sid, x } = await this.learner(a, id);
    await this.editable(sid, x);
    const s = await this.db.submission.upsert({ where: { assignmentId_studentId: { assignmentId: id, studentId: sid } }, create: { assignmentId: id, studentId: sid, text: b.text }, update: { text: b.text } });
    return { data: { id: s.id, status: s.status } };
  }

  @Post('assignments/:id/submission/file')
  @UseInterceptors(FileInterceptor('file', privateUpload('submissions', MAX)))
  async upload(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file?: Upload) {
    let sid: string;
    try {
      if (a.role !== 'STUDENT') throw Errors.forbidden();
      const r = await this.learner(a, id); sid = r.sid;
      await this.editable(sid, r.x);
    } catch (e) { discard(file); throw e; }
    const key = acceptUpload(file, 'submissions');
    await persistFile(this.db, key, file!);
    const s = await this.db.submission.upsert({ where: { assignmentId_studentId: { assignmentId: id, studentId: sid } }, create: { assignmentId: id, studentId: sid, fileKey: key, fileName: safeName(file!.originalname) }, update: { fileKey: key, fileName: safeName(file!.originalname) } });
    return { data: { id: s.id, fileName: s.fileName } };
  }

  @Post('assignments/:id/submit') @HttpCode(200)
  async submit(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    if (a.role !== 'STUDENT') throw Errors.forbidden();
    const { sid, x } = await this.learner(a, id);
    const s = await this.editable(sid, x);
    if (!s || (!s.text?.trim() && !s.fileKey)) throw Errors.badRequest('EMPTY_SUBMISSION');
    const now = new Date();
    const history = [...((s.history as any[]) ?? []), { version: s.version + 1, submittedAt: now, fileKey: s.fileKey, fileName: s.fileName }];
    const r = await this.db.submission.update({ where: { id: s.id }, data: { status: 'SUBMITTED', submittedAt: now, version: s.version + 1, history, marks: null, markedAt: null } });
    await audit(this.db, a, 'submission.submitted', 'Submission', s.id, { version: r.version });
    return { data: { id: r.id, status: r.status, version: r.version, submittedAt: r.submittedAt } };
  }

  @Get('submissions/:id/file')
  async file(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const s = await this.db.submission.findUnique({ where: { id }, include: { assignment: { select: { classId: true } } } });
    if (!s?.fileKey) throw Errors.notFound();
    if (a.role === 'STUDENT' || a.role === 'PARENT') await this.access.assertStudent(a, s.studentId, a.role === 'PARENT' ? 'results' : 'view');
    else await this.access.assertClass(a, s.assignment.classId, 'assignments.manage');
    await sendStored(this.db, res, s.fileKey, s.fileName ?? 'submission', mimeOf(s.fileName ?? ''));
  }
}
