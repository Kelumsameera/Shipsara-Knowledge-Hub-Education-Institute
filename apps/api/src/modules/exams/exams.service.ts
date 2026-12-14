import { Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { AuthContext, Errors, PrismaService, Tx, audit, emit } from '../../common/core';
import { AccessService } from '../../common/access.service';

/** Network grace for an answer saved just as the clock runs out (requests in flight). Not extra working time. */
export const SAVE_GRACE_MS = 30_000;

export interface Band { grade: string; min: number }
export function gradeFor(bands: Band[] | null | undefined, marks: number, total: number) {
  if (!bands?.length || total <= 0) return null;
  const pct = (marks / total) * 100;
  return [...bands].sort((a, b) => b.min - a.min).find((b) => pct >= b.min)?.grade ?? null;
}
export function shuffle<T>(xs: T[]) { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
/** Auto-mark objective questions; everything else waits for a teacher. */
export function autoMark(type: string, correctKey: string | null, answer: string | null | undefined, marks: number): number | null {
  if (type !== 'MCQ') return null;
  return answer != null && correctKey != null && answer === correctKey ? marks : 0;
}

@Injectable()
export class ExamsService {
  constructor(private db: PrismaService, private access: AccessService) {}

  /** Staff/teacher may manage this exam: class exams need the class assignment; others need creator or non-teacher staff. */
  async assertExamStaff(a: AuthContext, examId: string, perm: string) {
    const e = await this.db.examination.findUnique({ where: { id: examId } });
    if (!e) throw Errors.notFound();
    if (!a.permissions.includes(perm)) throw Errors.forbidden();
    if (e.classId) await this.access.assertClass(a, e.classId, perm);
    else if ((a.role === 'TEACHER' || a.role === 'ASSISTANT_TEACHER') && e.createdById !== a.userId) throw Errors.forbidden('NOT_ASSIGNED');
    return e;
  }

  /** A teacher may only set an exam on their own course (same rule as editing it); other staff are not limited to one. */
  async assertCourse(a: AuthContext, courseId: string) {
    if (a.role !== 'TEACHER' && a.role !== 'ASSISTANT_TEACHER') return;
    const c = await this.db.course.findUnique({ where: { id: courseId }, select: { teacherId: true } });
    if (!c || !a.teacherId || c.teacherId !== a.teacherId) throw Errors.forbidden('NOT_ASSIGNED');
  }

  /** The exam as it is now, locked until the transaction ends, so marks, approval and publication never overlap. */
  async lock(tx: Tx, examId: string) {
    await tx.$queryRaw`SELECT id FROM "Examination" WHERE id = ${examId} FOR UPDATE`;
    return tx.examination.findUniqueOrThrow({ where: { id: examId }, include: { class: { select: { nameEn: true, nameSi: true } } } });
  }

  /** Approval covers the marks as they were. Any later change needs a fresh approval before publishing. */
  async withdrawApproval(examId: string, tx: Tx) {
    await tx.examination.updateMany({ where: { id: examId, approvedAt: { not: null } }, data: { approvedAt: null, approvedById: null } });
  }

  /** Online results were built from the answers as they were. Once those change, results must be computed (and approved) again. */
  async reopenMarking(examId: string, tx: Tx) {
    await tx.examination.updateMany({ where: { id: examId, status: 'REVIEW' }, data: { status: 'MARKING', approvedAt: null, approvedById: null } });
  }

  /** Online results are final only when the exam has closed and nobody (extra time included) is still writing. */
  private async assertFinished(tx: Tx, e: { id: string; isOnline: boolean; endsAt: Date | null }) {
    if (!e.isOnline) return;
    if ((e.endsAt && e.endsAt > new Date()) || (await tx.examAttempt.count({ where: { examinationId: e.id, submittedAt: null } }))) throw Errors.conflict('EXAM_STILL_OPEN');
  }

  async recomputeTotal(tx: Tx, examId: string) {
    const agg = await tx.examQuestion.aggregate({ where: { examinationId: examId }, _sum: { marks: true } });
    await tx.examination.update({ where: { id: examId }, data: { totalMarks: agg._sum.marks ?? 0 } });
  }

  /** Students allowed to sit: active enrolment in the exam's class, or an active entitlement to its course. */
  async isEligible(studentId: string, e: { classId: string | null; courseId: string | null }) {
    if (e.classId) return (await this.db.enrollment.count({ where: { studentId, classId: e.classId, status: 'ACTIVE' } })) > 0;
    if (e.courseId) {
      const now = new Date();
      return (await this.db.accessEntitlement.count({ where: { studentId, courseId: e.courseId, revokedAt: null, OR: [{ validUntil: null }, { validUntil: { gt: now } }] } })) > 0;
    }
    return false;
  }

  /** Close any attempt whose deadline passed without submission, marking objective answers. */
  async finalizeExpired(examId?: string) {
    const stale = await this.db.examAttempt.findMany({ where: { submittedAt: null, deadlineAt: { lt: new Date(Date.now() - SAVE_GRACE_MS) }, ...(examId ? { examinationId: examId } : {}) }, select: { id: true, deadlineAt: true } });
    for (const s of stale) await this.submit(s.id, s.deadlineAt);
  }

  async submit(attemptId: string, at = new Date()) {
    return this.db.$transaction(async (tx) => {
      const [att] = await tx.$queryRaw<{ id: string; submittedAt: Date | null }[]>`SELECT id, "submittedAt" FROM "ExamAttempt" WHERE id = ${attemptId} FOR UPDATE`;
      if (!att) throw Errors.notFound();
      if (att.submittedAt) return tx.examAttempt.findUniqueOrThrow({ where: { id: attemptId } });
      const attempt = await tx.examAttempt.findUniqueOrThrow({ where: { id: attemptId }, include: { examination: { include: { questions: { include: { question: { select: { type: true, correctKey: true } } } } } }, answers: true } });
      let auto = 0;
      for (const q of attempt.examination.questions) {
        const ans = attempt.answers.find((x) => x.examQuestionId === q.id);
        const m = autoMark(q.question.type, q.question.correctKey, ans?.answer, q.marks);
        if (m === null) continue;
        auto += m;
        if (ans) await tx.examAnswer.update({ where: { id: ans.id }, data: { awardedMarks: m } });
        else await tx.examAnswer.create({ data: { attemptId, examQuestionId: q.id, answer: null, awardedMarks: 0 } });
      }
      await this.reopenMarking(attempt.examinationId, tx);
      return tx.examAttempt.update({ where: { id: attemptId }, data: { submittedAt: at, autoScore: auto } });
    });
  }

  /** Build results from each student's best submitted attempt; refuses while answers are unmarked. */
  async compute(a: AuthContext, examId: string) {
    const e = await this.assertExamStaff(a, examId, 'exams.mark');
    if (!e.isOnline) return this.toReview(a, examId); // physical exam marks are entered directly as results
    await this.finalizeExpired(examId);
    return this.db.$transaction(async (tx) => {
      const now = await this.lock(tx, examId);
      if (now.status === 'PUBLISHED') throw Errors.conflict('RESULTS_PUBLISHED');
      await this.assertFinished(tx, now);
      const attempts = await tx.examAttempt.findMany({ where: { examinationId: examId, submittedAt: { not: null } }, include: { answers: true } });
      const qCount = await tx.examQuestion.count({ where: { examinationId: examId } });
      const unmarked = attempts.filter((t) => t.answers.length < qCount || t.answers.some((x) => x.awardedMarks === null)).length;
      if (unmarked) throw Errors.conflict('UNMARKED_ANSWERS', [{ attempts: unmarked }]);
      const scheme = e.gradingSchemeId ? await tx.gradingScheme.findUnique({ where: { id: e.gradingSchemeId } }) : null;
      const best = new Map<string, number>();
      for (const t of attempts) { const s = t.answers.reduce((n, x) => n + (x.awardedMarks ?? 0), 0); best.set(t.studentId, Math.max(best.get(t.studentId) ?? 0, s)); }
      for (const [studentId, marks] of best) {
        const grade = gradeFor(scheme?.bands as Band[] | undefined, marks, e.totalMarks);
        await tx.examResult.upsert({ where: { examinationId_studentId: { examinationId: examId, studentId } }, create: { examinationId: examId, studentId, marks, totalMarks: e.totalMarks, grade, enteredById: a.userId }, update: { marks, totalMarks: e.totalMarks, grade, enteredById: a.userId } });
      }
      await tx.examination.update({ where: { id: examId }, data: { status: 'REVIEW', approvedAt: null, approvedById: null } });
      await audit(tx, a, 'exam.results_computed', 'Examination', examId, { students: best.size });
      return { students: best.size };
    }, { timeout: 30_000 });
  }

  private async toReview(a: AuthContext, examId: string) {
    return this.db.$transaction(async (tx) => {
      const now = await this.lock(tx, examId);
      if (now.status === 'PUBLISHED') throw Errors.conflict('RESULTS_PUBLISHED');
      const n = await tx.examResult.count({ where: { examinationId: examId } });
      if (!n) throw Errors.conflict('NO_RESULTS');
      await tx.examination.update({ where: { id: examId }, data: { status: 'REVIEW' } });
      await audit(tx, a, 'exam.sent_for_review', 'Examination', examId, { students: n });
      return { students: n };
    });
  }

  async approve(a: AuthContext, examId: string) {
    return this.db.$transaction(async (tx) => {
      const e = await this.lock(tx, examId);
      if (e.status !== 'REVIEW') throw Errors.conflict('NOT_IN_REVIEW');
      const r = await tx.examination.update({ where: { id: examId }, data: { approvedById: a.userId, approvedAt: new Date() } });
      await audit(tx, a, 'exam.results_approved', 'Examination', examId);
      return r;
    });
  }

  async publish(a: AuthContext, examId: string) {
    await this.finalizeExpired(examId);
    return this.db.$transaction(async (tx) => {
      const e = await this.lock(tx, examId);
      if (e.status !== 'REVIEW') throw Errors.conflict('NOT_IN_REVIEW');
      if (!e.approvedAt) throw Errors.conflict('NOT_APPROVED');
      await this.assertFinished(tx, e);
      const now = new Date();
      if (e.resultsAt && e.resultsAt > now) throw Errors.conflict('BEFORE_RESULT_DATE');
      const results = await tx.examResult.findMany({ where: { examinationId: examId }, select: { studentId: true } });
      await tx.examResult.updateMany({ where: { examinationId: examId }, data: { isPublished: true, publishedAt: now } });
      await tx.examination.update({ where: { id: examId }, data: { status: 'PUBLISHED', publishedAt: now, publishedById: a.userId } });
      for (const r of results) await emit(tx, 'results.published', { examinationId: examId, studentId: r.studentId, examName: e.titleEn, examNameSi: e.titleSi ?? e.titleEn }, `results:${examId}:${r.studentId}`);
      await audit(tx, a, 'exam.results_published', 'Examination', examId, { students: results.length });
      return { published: results.length };
    }, { timeout: 30_000 });
  }
}
