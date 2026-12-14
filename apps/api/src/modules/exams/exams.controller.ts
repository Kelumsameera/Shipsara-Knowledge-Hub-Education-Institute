import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Auth, AuthContext, Errors, PrismaService, RequirePermissions, ZodPipe, patchOf, audit, branchFilter, emit } from '../../common/core';
import { AccessService } from '../../common/access.service';
import { ExamsService, SAVE_GRACE_MS, shuffle, gradeFor, Band } from './exams.service';

const uuid = z.string().uuid();
const option = z.object({ key: z.string().regex(/^[A-H]$/), textEn: z.string().trim().min(1).max(1000), textSi: z.string().max(1000).optional().nullable() });
const questionBody = z.object({
  subjectId: uuid, gradeId: uuid.optional().nullable(), topic: z.string().trim().max(120).optional().nullable(), difficulty: z.number().int().min(1).max(5).default(2),
  type: z.enum(['MCQ', 'SHORT_ANSWER', 'STRUCTURED', 'ESSAY', 'PRACTICAL']), promptEn: z.string().trim().min(2).max(10_000), promptSi: z.string().max(10_000).optional().nullable(),
  options: z.array(option).min(2).max(8).optional().nullable(), correctKey: z.string().regex(/^[A-H]$/).optional().nullable(),
  modelAnswer: z.string().max(10_000).optional().nullable(), modelAnswerSi: z.string().max(10_000).optional().nullable(), marks: z.number().int().min(1).max(100).default(1),
});
const checkMcq = (q: Partial<z.infer<typeof questionBody>>) => {
  if (q.type === 'MCQ' && (!q.options?.length || !q.correctKey || !q.options.some((o) => o.key === q.correctKey))) throw Errors.badRequest('MCQ_NEEDS_OPTIONS_AND_ANSWER');
  if (q.options && new Set(q.options.map((o) => o.key)).size !== q.options.length) throw Errors.badRequest('DUPLICATE_OPTION_KEYS');
};
const examBody = z.object({
  titleEn: z.string().trim().min(2).max(200), titleSi: z.string().max(200).optional().nullable(),
  type: z.enum(['PHYSICAL', 'ONLINE', 'QUIZ', 'MOCK', 'TERM_TEST', 'COURSE_ASSESSMENT', 'PRACTICAL']).default('QUIZ'), isOnline: z.boolean().default(true),
  classId: uuid.optional().nullable(), courseId: uuid.optional().nullable(), termId: uuid.optional().nullable(),
  startsAt: z.coerce.date().optional().nullable(), endsAt: z.coerce.date().optional().nullable(), durationMin: z.number().int().min(1).max(600).optional().nullable(),
  maxAttempts: z.number().int().min(1).max(10).default(1), randomize: z.boolean().default(false), passMarks: z.number().int().min(0).optional().nullable(),
  gradingSchemeId: uuid.optional().nullable(), resultsAt: z.coerce.date().optional().nullable(),
  instructionsEn: z.string().max(5000).optional().nullable(), instructionsSi: z.string().max(5000).optional().nullable(),
});

/** Fields a student may see for a question during an attempt — never the answer key or model answer. */
const studentQ = (q: any, eq: any) => ({ examQuestionId: eq.id, type: q.type, promptEn: q.promptEn, promptSi: q.promptSi, hasImage: !!q.imageKey, marks: eq.marks, options: (q.options as any[] | null)?.map(({ key, textEn, textSi }) => ({ key, textEn, textSi })) ?? null });

@ApiTags('exams')
@Controller()
export class ExamsController {
  constructor(private db: PrismaService, private svc: ExamsService, private access: AccessService) {}

  // ── Question bank ───────────────────────────────────────
  @Get('question-bank') @RequirePermissions('exams.manage')
  async bank(@Query(new ZodPipe(z.object({ subjectId: uuid.optional(), gradeId: uuid.optional(), type: z.string().optional(), difficulty: z.coerce.number().int().optional(), topic: z.string().max(120).optional(), q: z.string().max(100).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(30) }))) q: any) {
    const where = { isActive: true, ...(q.subjectId ? { subjectId: q.subjectId } : {}), ...(q.gradeId ? { gradeId: q.gradeId } : {}), ...(q.type ? { type: q.type } : {}), ...(q.difficulty ? { difficulty: q.difficulty } : {}), ...(q.topic ? { topic: { contains: q.topic, mode: 'insensitive' as const } } : {}), ...(q.q ? { OR: [{ promptEn: { contains: q.q, mode: 'insensitive' as const } }, { promptSi: { contains: q.q } }] } : {}) };
    const [data, total] = await Promise.all([this.db.questionBank.findMany({ where, include: { subject: { select: { nameEn: true, nameSi: true } } }, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }), this.db.questionBank.count({ where })]);
    return { data, meta: { page: q.page, pageSize: q.pageSize, total } };
  }

  @Post('question-bank') @RequirePermissions('exams.manage')
  async addQuestion(@Auth() a: AuthContext, @Body(new ZodPipe(questionBody)) b: z.infer<typeof questionBody>) {
    checkMcq(b);
    const q = await this.db.questionBank.create({ data: { ...b, options: b.options ?? undefined, createdById: a.userId } });
    return { data: q };
  }

  @Patch('question-bank/:id') @RequirePermissions('exams.manage')
  async editQuestion(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(patchOf(questionBody))) b: Partial<z.infer<typeof questionBody>>) {
    const cur = await this.db.questionBank.findUnique({ where: { id } });
    if (!cur) throw Errors.notFound();
    if ((a.role === 'TEACHER' || a.role === 'ASSISTANT_TEACHER') && cur.createdById !== a.userId) throw Errors.forbidden('NOT_OWNER');
    // A question already used in an opened exam is frozen so past attempts stay consistent.
    if (await this.db.examQuestion.count({ where: { questionId: id, examination: { status: { notIn: ['DRAFT'] } } } })) throw Errors.conflict('QUESTION_IN_USE');
    checkMcq({ ...cur, ...b, options: (b.options ?? cur.options) as any, correctKey: b.correctKey ?? cur.correctKey } as any);
    return { data: await this.db.questionBank.update({ where: { id }, data: { ...b, options: b.options ?? undefined } }) };
  }

  @Delete('question-bank/:id') @HttpCode(204) @RequirePermissions('exams.manage')
  async archiveQuestion(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const cur = await this.db.questionBank.findUnique({ where: { id } });
    if (!cur) throw Errors.notFound();
    if ((a.role === 'TEACHER' || a.role === 'ASSISTANT_TEACHER') && cur.createdById !== a.userId) throw Errors.forbidden('NOT_OWNER');
    await this.db.questionBank.update({ where: { id }, data: { isActive: false } });
  }

  // ── Examinations (staff) ────────────────────────────────
  @Get('exams') @RequirePermissions('exams.read')
  async list(@Auth() a: AuthContext, @Query(new ZodPipe(z.object({ status: z.string().optional(), classId: uuid.optional() }))) q: { status?: string; classId?: string }) {
    const teacher = a.role === 'TEACHER' || a.role === 'ASSISTANT_TEACHER' ? { OR: [{ class: { teachers: { some: { teacherId: a.teacherId ?? '-' } } } }, { classId: null, createdById: a.userId }] } : a.branchIds ? { OR: [{ class: branchFilter(a) }, { classId: null }] } : {};
    return { data: await this.db.examination.findMany({ where: { ...teacher, ...(q.status ? { status: q.status as never } : {}), ...(q.classId ? { classId: q.classId } : {}) }, include: { class: { select: { nameEn: true, nameSi: true } }, _count: { select: { questions: true, attempts: true, results: true } } }, orderBy: { createdAt: 'desc' }, take: 200 }) };
  }

  @Post('exams') @RequirePermissions('exams.manage')
  async create(@Auth() a: AuthContext, @Body(new ZodPipe(examBody)) b: z.infer<typeof examBody>) {
    if (b.classId) await this.access.assertClass(a, b.classId, 'exams.manage');
    if (!b.classId && !b.courseId) throw Errors.badRequest('CLASS_OR_COURSE_REQUIRED');
    if (b.courseId) await this.svc.assertCourse(a, b.courseId);
    if (b.startsAt && b.endsAt && b.endsAt <= b.startsAt) throw Errors.badRequest('END_BEFORE_START');
    if (b.isOnline && (!b.startsAt || !b.endsAt || !b.durationMin)) throw Errors.badRequest('ONLINE_NEEDS_WINDOW_AND_DURATION');
    const e = await this.db.examination.create({ data: { ...b, createdById: a.userId } });
    await audit(this.db, a, 'exam.created', 'Examination', e.id, b);
    return { data: e };
  }

  @Patch('exams/:id')
  async update(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(patchOf(examBody))) b: Partial<z.infer<typeof examBody>>) {
    const e = await this.svc.assertExamStaff(a, id, 'exams.manage');
    if (!['DRAFT', 'SCHEDULED'].includes(e.status)) throw Errors.conflict('EXAM_LOCKED');
    if (b.classId && b.classId !== e.classId) await this.access.assertClass(a, b.classId, 'exams.manage');
    const classId = b.classId === undefined ? e.classId : b.classId, courseId = b.courseId === undefined ? e.courseId : b.courseId;
    if (!classId && !courseId) throw Errors.badRequest('CLASS_OR_COURSE_REQUIRED');
    // Without a class the course alone decides who may sit, so it is checked again when the class is taken away.
    if (courseId && (courseId !== e.courseId || (!classId && e.classId))) await this.svc.assertCourse(a, courseId);
    const r = await this.db.examination.update({ where: { id }, data: b });
    await audit(this.db, a, 'exam.updated', 'Examination', id, b);
    return { data: r };
  }

  @Get('exams/:id')
  async detail(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.svc.assertExamStaff(a, id, 'exams.read');
    return { data: await this.db.examination.findUnique({ where: { id }, include: { class: { select: { id: true, nameEn: true, nameSi: true } }, questions: { orderBy: { sortOrder: 'asc' }, include: { question: true } }, accommodations: true, gradingScheme: true, _count: { select: { attempts: true, results: true } } } }) };
  }

  @Post('exams/:id/questions') @HttpCode(200)
  async addQuestions(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ questionIds: z.array(uuid).min(1).max(200) }))) b: { questionIds: string[] }) {
    const e = await this.svc.assertExamStaff(a, id, 'exams.manage');
    if (e.status !== 'DRAFT') throw Errors.conflict('EXAM_LOCKED');
    const qs = await this.db.questionBank.findMany({ where: { id: { in: b.questionIds }, isActive: true } });
    if (qs.length !== b.questionIds.length) throw Errors.badRequest('UNKNOWN_QUESTION');
    const start = await this.db.examQuestion.count({ where: { examinationId: id } });
    await this.db.$transaction(async (tx) => {
      await tx.examQuestion.createMany({ data: b.questionIds.map((qid, i) => ({ examinationId: id, questionId: qid, sortOrder: start + i, marks: qs.find((q) => q.id === qid)!.marks })), skipDuplicates: true });
      await this.svc.recomputeTotal(tx, id);
    });
    return { data: await this.db.examination.findUnique({ where: { id }, select: { totalMarks: true, _count: { select: { questions: true } } } }) };
  }

  @Delete('exams/:id/questions/:eqId') @HttpCode(204)
  async removeQuestion(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Param('eqId', ParseUUIDPipe) eqId: string) {
    const e = await this.svc.assertExamStaff(a, id, 'exams.manage');
    if (e.status !== 'DRAFT') throw Errors.conflict('EXAM_LOCKED');
    await this.db.$transaction(async (tx) => { await tx.examQuestion.deleteMany({ where: { id: eqId, examinationId: id } }); await this.svc.recomputeTotal(tx, id); });
  }

  @Put('exams/:id/accommodations')
  async accommodate(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ studentId: uuid, extraMinutes: z.number().int().min(0).max(240), reason: z.string().max(300).optional() }))) b: { studentId: string; extraMinutes: number; reason?: string }) {
    await this.svc.assertExamStaff(a, id, 'exams.manage');
    const r = await this.db.examAccommodation.upsert({ where: { examinationId_studentId: { examinationId: id, studentId: b.studentId } }, create: { examinationId: id, ...b }, update: { extraMinutes: b.extraMinutes, reason: b.reason } });
    await audit(this.db, a, 'exam.accommodation_set', 'Examination', id, { studentId: b.studentId, extraMinutes: b.extraMinutes });
    return { data: r };
  }

  @Post('exams/:id/schedule') @HttpCode(200)
  async schedule(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const e = await this.svc.assertExamStaff(a, id, 'exams.manage');
    if (e.status !== 'DRAFT') throw Errors.conflict('NOT_DRAFT');
    if (e.isOnline && !(await this.db.examQuestion.count({ where: { examinationId: id } }))) throw Errors.conflict('NO_QUESTIONS');
    const r = await this.db.examination.update({ where: { id }, data: { status: 'SCHEDULED' } });
    await audit(this.db, a, 'exam.scheduled', 'Examination', id);
    await emit(this.db, 'exam.scheduled', { examinationId: id }, `exam.scheduled:${id}`);
    return { data: r };
  }

  // ── Student side ────────────────────────────────────────
  private examState(e: { status: string; startsAt: Date | null; endsAt: Date | null; isOnline: boolean }) {
    const now = Date.now();
    if (e.status === 'PUBLISHED') return 'RESULTS';
    if (!e.isOnline) return 'PHYSICAL';
    if (e.status === 'DRAFT') return 'HIDDEN';
    if (e.startsAt && now < e.startsAt.getTime()) return 'UPCOMING';
    if (e.endsAt && now > e.endsAt.getTime()) return 'CLOSED';
    return 'OPEN';
  }

  @Get('me/exams')
  async myExams(@Auth() a: AuthContext, @Query('studentId') studentId?: string) {
    const sid = a.role === 'STUDENT' ? a.studentId : studentId;
    if (!sid) throw Errors.badRequest('STUDENT_REQUIRED');
    await this.access.assertStudent(a, sid, 'view');
    const showResults = await this.mayReadResults(a, sid);
    const now = new Date();
    const ents = await this.db.accessEntitlement.findMany({ where: { studentId: sid, revokedAt: null, OR: [{ validUntil: null }, { validUntil: { gt: now } }] }, select: { courseId: true } });
    const exams = await this.db.examination.findMany({
      where: { status: { not: 'DRAFT' }, OR: [{ class: { enrollments: { some: { studentId: sid, status: 'ACTIVE' } } } }, { courseId: { in: ents.map((e) => e.courseId) } }] },
      select: { id: true, titleEn: true, titleSi: true, type: true, isOnline: true, status: true, startsAt: true, endsAt: true, durationMin: true, maxAttempts: true, totalMarks: true, class: { select: { nameEn: true, nameSi: true } }, attempts: { where: { studentId: sid }, select: { id: true, attemptNo: true, submittedAt: true, deadlineAt: true } }, results: { where: { studentId: sid, isPublished: true }, select: { marks: true, totalMarks: true, grade: true, teacherComment: true } } },
      orderBy: { startsAt: 'desc' }, take: 100,
    });
    return { data: exams.map(({ results, attempts, ...e }) => ({ ...e, state: this.examState(e), attemptsUsed: attempts.length, openAttemptId: attempts.find((t) => !t.submittedAt && t.deadlineAt.getTime() + SAVE_GRACE_MS > Date.now())?.id ?? null, result: showResults ? results[0] ?? null : null })) };
  }

  /** A parent link may allow the exam dates but not the marks. */
  private async mayReadResults(a: AuthContext, studentId: string) {
    if (a.role !== 'PARENT') return true;
    return this.access.assertStudent(a, studentId, 'results').then(() => true, () => false);
  }

  /** Start (or resume) an attempt. The deadline is fixed on the server and never extended by the client. */
  @Post('exams/:id/attempts')
  async start(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    if (a.role !== 'STUDENT' || !a.studentId) throw Errors.forbidden('STUDENTS_ONLY');
    const sid = a.studentId;
    const e = await this.db.examination.findUnique({ where: { id }, include: { questions: { select: { id: true, sortOrder: true } }, accommodations: { where: { studentId: sid } } } });
    if (!e || !e.isOnline || e.status === 'DRAFT') throw Errors.notFound();
    if (!(await this.svc.isEligible(sid, e))) throw Errors.forbidden('NOT_ELIGIBLE');
    const state = this.examState(e);
    if (state !== 'OPEN') throw Errors.forbidden(state === 'UPCOMING' ? 'NOT_STARTED' : 'EXAM_CLOSED');
    await this.svc.finalizeExpired(id);
    const prior = await this.db.examAttempt.findMany({ where: { examinationId: id, studentId: sid }, orderBy: { attemptNo: 'desc' } });
    const open = prior.find((p) => !p.submittedAt);
    if (open) return { data: { attemptId: open.id, resumed: true } };
    if (prior.length >= e.maxAttempts) throw Errors.forbidden('NO_ATTEMPTS_LEFT');
    const extra = e.accommodations[0]?.extraMinutes ?? 0;
    const now = Date.now();
    const deadline = Math.min(now + ((e.durationMin ?? 60) + extra) * 60_000, e.endsAt!.getTime() + extra * 60_000);
    const order = (e.randomize ? shuffle(e.questions) : [...e.questions].sort((x, y) => x.sortOrder - y.sortOrder)).map((q) => q.id);
    try {
      const t = await this.db.examAttempt.create({ data: { examinationId: id, studentId: sid, attemptNo: prior.length + 1, deadlineAt: new Date(deadline), extraMinutes: extra, questionOrder: order } });
      await this.db.examination.updateMany({ where: { id, status: 'SCHEDULED' }, data: { status: 'OPEN' } });
      return { data: { attemptId: t.id, resumed: false } };
    } catch (err) { if ((err as { code?: string }).code === 'P2002') { const t = await this.db.examAttempt.findFirstOrThrow({ where: { examinationId: id, studentId: sid, submittedAt: null } }); return { data: { attemptId: t.id, resumed: true } }; } throw err; }
  }

  private async ownAttempt(a: AuthContext, attemptId: string) {
    const t = await this.db.examAttempt.findUnique({ where: { id: attemptId }, include: { examination: true } });
    if (!t) throw Errors.notFound();
    if (a.role !== 'STUDENT' || t.studentId !== a.studentId) throw Errors.forbidden();
    return t;
  }

  @Get('attempts/:id')
  async attempt(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    let t = await this.ownAttempt(a, id);
    if (!t.submittedAt && t.deadlineAt.getTime() + SAVE_GRACE_MS < Date.now()) { await this.svc.submit(id, t.deadlineAt); t = await this.ownAttempt(a, id); }
    const eqs = await this.db.examQuestion.findMany({ where: { id: { in: t.questionOrder } }, include: { question: true } });
    const answers = await this.db.examAnswer.findMany({ where: { attemptId: id }, select: { examQuestionId: true, answer: true, savedAt: true } });
    const byId = new Map(eqs.map((x) => [x.id, x]));
    const e = t.examination;
    return { data: {
      attemptId: t.id, examTitleEn: e.titleEn, examTitleSi: e.titleSi, instructionsEn: e.instructionsEn, instructionsSi: e.instructionsSi, totalMarks: e.totalMarks,
      serverNow: new Date(), deadlineAt: t.deadlineAt, submittedAt: t.submittedAt,
      questions: t.questionOrder.map((qid) => byId.get(qid)).filter(Boolean).map((eq) => studentQ(eq!.question, eq)), answers,
    } };
  }

  /** Autosave one or many answers (many = recovery after a network drop). Late saves are refused, not silently dropped. */
  @Put('attempts/:id/answers')
  async save(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ answers: z.array(z.object({ examQuestionId: uuid, answer: z.string().max(20_000).nullable() })).min(1).max(200) }))) b: { answers: { examQuestionId: string; answer: string | null }[] }) {
    const t = await this.ownAttempt(a, id);
    if (t.submittedAt) throw Errors.conflict('ALREADY_SUBMITTED');
    if (Date.now() > t.deadlineAt.getTime() + SAVE_GRACE_MS) throw Errors.conflict('TIME_UP');
    const allowed = new Set(t.questionOrder);
    if (b.answers.some((x) => !allowed.has(x.examQuestionId))) throw Errors.badRequest('UNKNOWN_QUESTION');
    await this.db.$transaction(b.answers.map((x) => this.db.examAnswer.upsert({ where: { attemptId_examQuestionId: { attemptId: id, examQuestionId: x.examQuestionId } }, create: { attemptId: id, examQuestionId: x.examQuestionId, answer: x.answer }, update: { answer: x.answer } })));
    return { data: { saved: b.answers.length, serverNow: new Date(), deadlineAt: t.deadlineAt } };
  }

  @Post('attempts/:id/submit') @HttpCode(200)
  async submit(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const t = await this.ownAttempt(a, id);
    const at = Date.now() > t.deadlineAt.getTime() ? t.deadlineAt : new Date();
    const r = await this.svc.submit(id, at);
    // Score is withheld until results are published.
    return { data: { attemptId: r.id, submittedAt: r.submittedAt } };
  }

  /** After publication only: the student's answers with marks, feedback and the correct answers. */
  @Get('attempts/:id/review')
  async review(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const t = await this.db.examAttempt.findUnique({ where: { id }, include: { examination: true, answers: true } });
    if (!t) throw Errors.notFound();
    await this.access.assertStudent(a, t.studentId, 'results');
    if (t.examination.status !== 'PUBLISHED') throw Errors.forbidden('RESULTS_NOT_PUBLISHED');
    const eqs = await this.db.examQuestion.findMany({ where: { id: { in: t.questionOrder } }, include: { question: true } });
    return { data: t.questionOrder.map((qid) => { const eq = eqs.find((x) => x.id === qid)!; const ans = t.answers.find((x) => x.examQuestionId === qid); return { ...studentQ(eq.question, eq), correctKey: eq.question.correctKey, modelAnswer: eq.question.modelAnswer, modelAnswerSi: eq.question.modelAnswerSi, answer: ans?.answer ?? null, awardedMarks: ans?.awardedMarks ?? null, feedback: ans?.feedback ?? null }; }) };
  }

  // ── Marking, approval, publication ──────────────────────
  @Get('exams/:id/marking')
  async marking(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.svc.assertExamStaff(a, id, 'exams.mark');
    await this.svc.finalizeExpired(id);
    const attempts = await this.db.examAttempt.findMany({ where: { examinationId: id, submittedAt: { not: null } }, include: { student: { select: { studentNo: true, fullNameEn: true } }, answers: { include: { examQuestion: { include: { question: { select: { type: true, promptEn: true, modelAnswer: true, correctKey: true } } } } } } }, orderBy: { submittedAt: 'asc' } });
    return { data: attempts.map((t) => ({ id: t.id, student: t.student, attemptNo: t.attemptNo, submittedAt: t.submittedAt, autoScore: t.autoScore, pending: t.answers.filter((x) => x.awardedMarks === null).length, answers: t.answers.map((x) => ({ id: x.id, type: x.examQuestion.question.type, prompt: x.examQuestion.question.promptEn, modelAnswer: x.examQuestion.question.modelAnswer, max: x.examQuestion.marks, answer: x.answer, awardedMarks: x.awardedMarks, feedback: x.feedback })) })) };
  }

  @Put('answers/:id/mark')
  async mark(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ awardedMarks: z.number().int().min(0), feedback: z.string().max(2000).optional().nullable() }))) b: { awardedMarks: number; feedback?: string | null }) {
    const ans = await this.db.examAnswer.findUnique({ where: { id }, include: { examQuestion: true, attempt: { select: { examinationId: true, submittedAt: true } } } });
    if (!ans) throw Errors.notFound();
    const e = await this.svc.assertExamStaff(a, ans.attempt.examinationId, 'exams.mark');
    if (!ans.attempt.submittedAt) throw Errors.conflict('NOT_SUBMITTED');
    if (b.awardedMarks > ans.examQuestion.marks) throw Errors.badRequest('MARKS_EXCEED_MAX');
    return { data: await this.db.$transaction(async (tx) => {
      if ((await this.svc.lock(tx, e.id)).status === 'PUBLISHED') throw Errors.conflict('RESULTS_PUBLISHED');
      const r = await tx.examAnswer.update({ where: { id }, data: { awardedMarks: b.awardedMarks, feedback: b.feedback ?? null, markedById: a.userId } });
      await this.svc.reopenMarking(e.id, tx);
      await audit(tx, a, 'exam.answer_marked', 'ExamAnswer', id, { awardedMarks: b.awardedMarks });
      return r;
    }) };
  }

  /** Physical / offline exams: teachers enter marks per student. */
  @Put('exams/:id/results')
  async enter(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ totalMarks: z.number().int().min(1).max(1000).optional(), rows: z.array(z.object({ studentId: uuid, marks: z.number().int().min(0), teacherComment: z.string().max(1000).optional().nullable() })).min(1).max(500) }))) b: { totalMarks?: number; rows: { studentId: string; marks: number; teacherComment?: string | null }[] }) {
    const e = await this.svc.assertExamStaff(a, id, 'exams.mark');
    if (e.status === 'PUBLISHED') throw Errors.conflict('RESULTS_PUBLISHED');
    const total = b.totalMarks ?? e.totalMarks;
    if (!total) throw Errors.badRequest('TOTAL_MARKS_REQUIRED');
    if (b.rows.some((r) => r.marks > total)) throw Errors.badRequest('MARKS_EXCEED_MAX');
    for (const r of b.rows) if (!(await this.svc.isEligible(r.studentId, e))) throw Errors.badRequest('STUDENT_NOT_IN_CLASS', [{ studentId: r.studentId }]);
    const scheme = e.gradingSchemeId ? await this.db.gradingScheme.findUnique({ where: { id: e.gradingSchemeId } }) : null;
    await this.db.$transaction(async (tx) => {
      // Someone may have approved or published while the rows above were checked.
      if ((await this.svc.lock(tx, id)).status === 'PUBLISHED') throw Errors.conflict('RESULTS_PUBLISHED');
      if (total !== e.totalMarks) await tx.examination.update({ where: { id }, data: { totalMarks: total } });
      for (const r of b.rows) {
        const grade = gradeFor(scheme?.bands as Band[] | undefined, r.marks, total);
        await tx.examResult.upsert({ where: { examinationId_studentId: { examinationId: id, studentId: r.studentId } }, create: { examinationId: id, studentId: r.studentId, marks: r.marks, totalMarks: total, grade, teacherComment: r.teacherComment ?? null, enteredById: a.userId }, update: { marks: r.marks, totalMarks: total, grade, teacherComment: r.teacherComment ?? null, enteredById: a.userId } });
      }
      await this.svc.withdrawApproval(id, tx);
      await audit(tx, a, 'exam.results_entered', 'Examination', id, { rows: b.rows.length });
    }, { timeout: 30_000 });
    return { data: { saved: b.rows.length } };
  }

  @Put('exams/:id/results/:studentId/comment')
  async comment(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Param('studentId', ParseUUIDPipe) studentId: string, @Body(new ZodPipe(z.object({ teacherComment: z.string().max(1000) }))) b: { teacherComment: string }) {
    const e = await this.svc.assertExamStaff(a, id, 'exams.mark');
    if (e.status === 'PUBLISHED') throw Errors.conflict('RESULTS_PUBLISHED');
    return { data: await this.db.examResult.update({ where: { examinationId_studentId: { examinationId: id, studentId } }, data: { teacherComment: b.teacherComment } }) };
  }

  @Post('exams/:id/compute') @HttpCode(200)
  async compute(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) { return { data: await this.svc.compute(a, id) }; }

  @Get('exams/:id/results')
  async results(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.svc.assertExamStaff(a, id, 'exams.read');
    return { data: await this.db.examResult.findMany({ where: { examinationId: id }, include: { student: { select: { studentNo: true, fullNameEn: true, fullNameSi: true } } }, orderBy: { marks: 'desc' } }) };
  }

  /** Approval by someone with results.publish who did not author the exam (when another approver exists). */
  @Post('exams/:id/approve') @HttpCode(200) @RequirePermissions('results.publish')
  async approve(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.svc.assertExamStaff(a, id, 'results.publish');
    return { data: await this.svc.approve(a, id) };
  }

  @Post('exams/:id/publish') @HttpCode(200) @RequirePermissions('results.publish')
  async publish(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.svc.assertExamStaff(a, id, 'results.publish');
    return { data: await this.svc.publish(a, id) };
  }

  /** Published results only, for the student/parent portal (parents need results permission on the link). */
  @Get('students/:id/results')
  async studentResults(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.access.assertStudent(a, id, 'results');
    const rows = await this.db.examResult.findMany({ where: { studentId: id, isPublished: true }, include: { examination: { select: { id: true, titleEn: true, titleSi: true, type: true, passMarks: true, publishedAt: true, class: { select: { nameEn: true, nameSi: true, subject: { select: { nameEn: true, nameSi: true } } } } } } }, orderBy: { publishedAt: 'desc' } });
    const attempts = await this.db.examAttempt.findMany({ where: { studentId: id, examinationId: { in: rows.map((r) => r.examinationId) }, submittedAt: { not: null } }, select: { id: true, examinationId: true }, orderBy: { attemptNo: 'desc' } });
    return { data: rows.map((r) => ({ ...r, passed: r.examination.passMarks == null ? null : r.marks >= r.examination.passMarks, attemptId: attempts.find((t) => t.examinationId === r.examinationId)?.id ?? null })) };
  }

  @Get('grading-schemes') @RequirePermissions('exams.read')
  async schemes() { return { data: await this.db.gradingScheme.findMany({ orderBy: { name: 'asc' } }) }; }
}
