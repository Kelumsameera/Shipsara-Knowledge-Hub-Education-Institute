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

  /** Approval covers the marks as they were. Any later change needs a fresh approval before publishing. */
  async withdrawApproval(e: { id: string; approvedAt: Date | null }, tx: Tx = this.db) {
    if (e.approvedAt) await tx.examination.update({ where: { id: e.id }, data: { approvedAt: null, approvedById: null } });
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
      return tx.examAttempt.update({ where: { id: attemptId }, data: { submittedAt: at, autoScore: auto } });
    });
  }

  /** Build results from each student's best submitted attempt; refuses while answers are unmarked. */
  async compute(a: AuthContext, examId: string) {
    const e = await this.assertExamStaff(a, examId, 'exams.mark');
    if (!e.isOnline) return this.toReview(a, examId); // physical exam marks are entered directly as results
    await this.finalizeExpired(examId);
    const attempts = await this.db.examAttempt.findMany({ where: { examinationId: examId, submittedAt: { not: null } }, include: { answers: true } });
    const qCount = await this.db.examQuestion.count({ where: { examinationId: examId } });
    const unmarked = attempts.filter((t) => t.answers.length < qCount || t.answers.some((x) => x.awardedMarks === null)).length;
    if (unmarked) throw Errors.conflict('UNMARKED_ANSWERS', [{ attempts: unmarked }]);
    const scheme = e.gradingSchemeId ? await this.db.gradingScheme.findUnique({ where: { id: e.gradingSchemeId } }) : null;
    const best = new Map<string, number>();
    for (const t of attempts) { const s = t.answers.reduce((n, x) => n + (x.awardedMarks ?? 0), 0); best.set(t.studentId, Math.max(best.get(t.studentId) ?? 0, s)); }
    await this.db.$transaction(async (tx) => {
      for (const [studentId, marks] of best) {
        const grade = gradeFor(scheme?.bands as Band[] | undefined, marks, e.totalMarks);
        await tx.examResult.upsert({ where: { examinationId_studentId: { examinationId: examId, studentId } }, create: { examinationId: examId, studentId, marks, totalMarks: e.totalMarks, grade, enteredById: a.userId }, update: { marks, totalMarks: e.totalMarks, grade, enteredById: a.userId } });
      }
      await tx.examination.update({ where: { id: examId }, data: { status: 'REVIEW', approvedAt: null, approvedById: null } });
      await audit(tx, a, 'exam.results_computed', 'Examination', examId, { students: best.size });
    });
    return { students: best.size };
  }

  private async toReview(a: AuthContext, examId: string) {
    const n = await this.db.examResult.count({ where: { examinationId: examId } });
    if (!n) throw Errors.conflict('NO_RESULTS');
    await this.db.examination.update({ where: { id: examId }, data: { status: 'REVIEW' } });
    await audit(this.db, a, 'exam.sent_for_review', 'Examination', examId, { students: n });
    return { students: n };
  }

  async publish(a: AuthContext, examId: string) {
    const e = await this.db.examination.findUnique({ where: { id: examId }, include: { class: { select: { nameEn: true, nameSi: true } } } });
    if (!e) throw Errors.notFound();
    if (e.status !== 'REVIEW') throw Errors.conflict('NOT_IN_REVIEW');
    if (!e.approvedAt) throw Errors.conflict('NOT_APPROVED');
    if (e.resultsAt && e.resultsAt > new Date()) throw Errors.conflict('BEFORE_RESULT_DATE');
    const now = new Date();
    return this.db.$transaction(async (tx) => {
      const results = await tx.examResult.findMany({ where: { examinationId: examId }, select: { studentId: true } });
      await tx.examResult.updateMany({ where: { examinationId: examId }, data: { isPublished: true, publishedAt: now } });
      await tx.examination.update({ where: { id: examId }, data: { status: 'PUBLISHED', publishedAt: now, publishedById: a.userId } });
      for (const r of results) await emit(tx, 'results.published', { examinationId: examId, studentId: r.studentId, examName: e.titleEn, examNameSi: e.titleSi ?? e.titleEn }, `results:${examId}:${r.studentId}`);
      await audit(tx, a, 'exam.results_published', 'Examination', examId, { students: results.length });
      return { published: results.length };
    });
  }
}
