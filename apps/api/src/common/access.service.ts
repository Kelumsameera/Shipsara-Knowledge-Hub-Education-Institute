import { Injectable } from '@nestjs/common';
import { PrismaService, AuthContext, Errors, Tx } from './core';

export type StudentCapability = 'view' | 'results' | 'fees' | 'pay' | 'manage';

/**
 * Object-level authorization for student data. Every endpoint returning a
 * student's records must pass through here — this is the IDOR boundary.
 */
@Injectable()
export class AccessService {
  constructor(private db: PrismaService) {}

  async assertStudent(auth: AuthContext, studentId: string, cap: StudentCapability = 'view') {
    const student = await this.db.student.findFirst({ where: { id: studentId, deletedAt: null }, select: { id: true, branchId: true } });
    if (!student) throw Errors.notFound();

    switch (auth.role) {
      case 'STUDENT':
        if (auth.studentId === studentId && cap !== 'manage') return student;
        break;
      case 'PARENT': {
        if (!auth.guardianId) break;
        const link = await this.db.studentGuardian.findUnique({ where: { studentId_guardianId: { studentId, guardianId: auth.guardianId } } });
        if (!link || !link.verifiedAt || cap === 'manage') break;
        if (link.restricted && cap !== 'view') break;
        if (cap === 'results' && !link.canViewResults) break;
        if (cap === 'fees' && !link.canViewFees) break;
        if (cap === 'pay' && !link.canPay) break;
        return student;
      }
      case 'TEACHER':
      case 'ASSISTANT_TEACHER': {
        if (!auth.teacherId || cap === 'manage' || cap === 'fees' || cap === 'pay') break;
        const n = await this.db.enrollment.count({
          where: { studentId, status: 'ACTIVE', class: { teachers: { some: { teacherId: auth.teacherId } } } },
        });
        if (n > 0) return student;
        break;
      }
      default: {
        const need = cap === 'manage' ? 'students.manage' : cap === 'fees' || cap === 'pay' ? 'finance.read' : 'students.read';
        if (auth.permissions.includes(need) && (auth.branchIds === null || auth.branchIds.includes(student.branchId))) return student;
      }
    }
    throw Errors.forbidden();
  }

  /** Teachers may only act on classes they are assigned to; staff need the permission and branch. */
  async assertClass(auth: AuthContext, classId: string, permission: string) {
    const cls = await this.db.class.findUnique({ where: { id: classId }, select: { id: true, branchId: true, teachers: { select: { teacherId: true } } } });
    if (!cls) throw Errors.notFound();
    if (!auth.permissions.includes(permission)) throw Errors.forbidden();
    if (auth.branchIds !== null && !auth.branchIds.includes(cls.branchId)) throw Errors.forbidden('BRANCH_SCOPE');
    if ((auth.role === 'TEACHER' || auth.role === 'ASSISTANT_TEACHER') && !cls.teachers.some((t) => t.teacherId === auth.teacherId)) {
      throw Errors.forbidden('NOT_ASSIGNED');
    }
    return cls;
  }

  /** Attendance delegation applies only to the currently assigned session. */
  async assertAttendanceSession(auth: AuthContext, sessionId: string, permission: string, tx?: Tx) {
    // Synchronize attendance writes with updates that remove or replace the substitute.
    if (tx) await tx.$queryRaw`SELECT id FROM "ClassSession" WHERE id = ${sessionId} FOR UPDATE`;
    const session = await (tx ?? this.db).classSession.findUnique({
      where: { id: sessionId },
      include: { class: { include: { teachers: { select: { teacherId: true } } } } },
    });
    if (!session) throw Errors.notFound();
    if (!auth.permissions.includes(permission)) throw Errors.forbidden();
    if (auth.branchIds !== null && !auth.branchIds.includes(session.class.branchId)) throw Errors.forbidden('BRANCH_SCOPE');
    if (auth.role === 'TEACHER' || auth.role === 'ASSISTANT_TEACHER') {
      const assigned = session.class.teachers.some((teacher) => teacher.teacherId === auth.teacherId);
      if (!assigned && (!auth.teacherId || session.substituteTeacherId !== auth.teacherId)) throw Errors.forbidden('NOT_ASSIGNED');
    }
    return session;
  }

  /** Student IDs visible to a parent (verified links only). */
  async guardianStudentIds(guardianId: string) {
    const links = await this.db.studentGuardian.findMany({ where: { guardianId, verifiedAt: { not: null } }, select: { studentId: true } });
    return links.map((l) => l.studentId);
  }
}
