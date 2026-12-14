import { getSetting } from "../../common/settings";
import { Injectable } from "@nestjs/common";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Prisma } from "@skh/database";
import type { StudentRegistrationInput } from "@skh/validation";
import { orderFrom } from "@skh/validation";
import {
  PrismaService,
  AuthContext,
  Errors,
  audit,
  emit,
  nextDocumentNumber,
  narrowBranch,
  randomToken,
  sha256,
} from "../../common/core";
import { AccessService } from "../../common/access.service";
import { sendEventSoon } from "../../common/dispatch";
import { consentDecisionOrder } from "../../common/recording-consent";
import {
  acceptUpload,
  discard,
  mimeOf,
  readPrivateBytes,
  STORAGE_ROOT,
  type Upload,
} from "../../common/files";

type Clearable =
  | "fullNameSi"
  | "preferredName"
  | "school"
  | "gradeId"
  | "address"
  | "phone"
  | "email"
  | "emergencyName"
  | "emergencyPhone";
type PatchField =
  | "branchId"
  | "fullNameEn"
  | "dateOfBirth"
  | "medium"
  | Clearable;
/** Changed details of a student; null clears an optional one. */
export type StudentPatch = {
  [K in PatchField]?:
    | StudentRegistrationInput[K]
    | (K extends Clearable ? null : never);
};

const STUDENT_PHOTO_DIR = "student-photos";
const storedPhotoFile = (photoKey: string): Upload => ({
  path: path.join(STORAGE_ROOT, photoKey.replace(/\.\w+$/, "")),
  mimetype: "application/octet-stream",
  size: 0,
  originalname: "student-photo",
});

@Injectable()
export class StudentsService {
  constructor(
    private db: PrismaService,
    private access: AccessService,
  ) {}

  /** Online self/parent registration or staff-assisted registration. Creates an APPLICANT pending review. */
  async register(input: StudentRegistrationInput, actor: AuthContext | null) {
    const branch = await this.db.branch.findFirst({
      where: { id: input.branchId, isActive: true },
    });
    if (!branch) throw Errors.badRequest("BRANCH_INVALID");

    // Applicants may only ask for open classes. Another branch's class is fine: enrolment, not branch, decides attendance.
    const classIds = [...new Set(input.classIds)];
    if (classIds.length) {
      const ok = await this.db.class.count({
        where: {
          id: { in: classIds },
          isActive: true,
          ...(actor ? {} : { isPublic: true }),
        },
      });
      if (ok !== classIds.length) throw Errors.badRequest("CLASS_INVALID");
    }

    const duplicates = await this.findDuplicates(
      input.fullNameEn,
      input.dateOfBirth,
      input.guardian.phone,
    );

    return this.db.$transaction(async (tx) => {
      let guardian = await tx.guardian.findFirst({
        where: { phone: input.guardian.phone },
      });
      if (!guardian) {
        guardian = await tx.guardian.create({
          data: {
            fullName: input.guardian.fullName,
            phone: input.guardian.phone,
            email: input.guardian.email || null,
          },
        });
      }
      const student = await tx.student.create({
        data: {
          branchId: input.branchId,
          fullNameEn: input.fullNameEn,
          fullNameSi: input.fullNameSi,
          preferredName: input.preferredName,
          dateOfBirth: input.dateOfBirth,
          school: input.school,
          gradeId: input.gradeId,
          medium: input.medium,
          address: input.address,
          phone: input.phone,
          email: input.email,
          emergencyName: input.emergencyName,
          emergencyPhone: input.emergencyPhone,
          status: "APPLICANT",
          // Self-registered guardian links stay unverified until staff approve the application.
          guardians: {
            create: {
              guardianId: guardian.id,
              relation: input.guardian.relation,
              isPrimary: true,
            },
          },
          consents: {
            create: [
              {
                type: "DATA_PROCESSING",
                granted: true,
                grantedById: actor?.userId ?? `guardian:${guardian.id}`,
              },
              ...(input.consentRecording
                ? [
                    {
                      type: "RECORDING",
                      granted: true,
                      grantedById: actor?.userId ?? `guardian:${guardian.id}`,
                    },
                  ]
                : []),
            ],
          },
        },
      });
      for (const classId of classIds) {
        await tx.enrollment.create({
          data: { studentId: student.id, classId, status: "WAITLISTED" },
        });
      }
      for (const courseId of input.courseIds) {
        const course = await tx.course.findUnique({ where: { id: courseId }, select: { id: true } });
        if (course) await tx.studentCourseInterest.upsert({
          where: { studentId_courseId: { studentId: student.id, courseId } },
          create: { studentId: student.id, courseId },
          update: {},
        });
      }
      await audit(
        tx,
        actor,
        "student.registered",
        "Student",
        student.id,
        { duplicates: duplicates.map((d) => d.id) },
        input.branchId,
      );
      await emit(tx, "student.registered", { studentId: student.id, eventId: `reg-${student.id}` }, `student.registered:${student.id}`);
      sendEventSoon(this.db, `student.registered:${student.id}`);
      return {
        id: student.id,
        status: student.status,
        possibleDuplicates: actor ? duplicates : undefined,
      };
    });
  }

  findDuplicates(fullNameEn: string, dob: Date, guardianPhone: string) {
    return this.db.student.findMany({
      where: {
        deletedAt: null,
        OR: [
          {
            fullNameEn: { equals: fullNameEn, mode: "insensitive" },
            dateOfBirth: dob,
          },
          {
            dateOfBirth: dob,
            guardians: { some: { guardian: { phone: guardianPhone } } },
          },
        ],
      },
      select: { id: true, studentNo: true, fullNameEn: true, status: true },
      take: 5,
    });
  }

  /** Approval assigns a permanent, never-reused student number, verifies the guardian link, activates enrolments and creates logins. */
  async approve(auth: AuthContext, id: string) {
    const s = await this.access.assertStudent(auth, id, "manage");
    if (!auth.permissions.includes("students.approve"))
      throw Errors.forbidden();
    return this.db.$transaction(async (tx) => {
      const student = await tx.student.findUniqueOrThrow({
        where: { id },
        include: {
          guardians: { include: { guardian: true } },
          enrollments: true,
        },
      });
      if (student.status !== "APPLICANT") throw Errors.conflict("NOT_PENDING");
      const studentNo = await nextDocumentNumber(
        tx,
        "STUDENT",
        (await getSetting(tx, "settings.academic")).studentIdFormat,
      );

      const studentRole = await tx.role.findUniqueOrThrow({
        where: { key: "STUDENT" },
      });
      const parentRole = await tx.role.findUniqueOrThrow({
        where: { key: "PARENT" },
      });

      // Student login uses the student number as username; password is set via invitation link.
      const user = await tx.user.create({
        data: {
          displayName: student.preferredName ?? student.fullNameEn,
          username: studentNo,
          email: student.email,
          roles: { create: { roleId: studentRole.id } },
          status: "INVITED",
        },
      });
      const invites: { userId: string; token: string }[] = [];
      const sInvite = randomToken();
      await tx.verificationToken.create({
        data: {
          userId: user.id,
          purpose: "INVITATION",
          tokenHash: sha256(sInvite),
          expiresAt: new Date(Date.now() + 7 * 86_400_000),
        },
      });
      invites.push({ userId: user.id, token: sInvite });

      for (const link of student.guardians) {
        await tx.studentGuardian.update({
          where: { id: link.id },
          data: { verifiedAt: new Date(), verifiedById: auth.userId },
        });
        if (!link.guardian.userId) {
          const gUser =
            (await tx.user.findUnique({
              where: { phone: link.guardian.phone },
            })) ??
            (await tx.user.create({
              data: {
                displayName: link.guardian.fullName,
                phone: link.guardian.phone,
                email: link.guardian.email,
                status: "INVITED",
              },
            }));
          const hasParentRole = await tx.userRole.findFirst({
            where: { userId: gUser.id, roleId: parentRole.id },
          });
          if (!hasParentRole)
            await tx.userRole.create({
              data: { userId: gUser.id, roleId: parentRole.id },
            });
          await tx.guardian.update({
            where: { id: link.guardian.id },
            data: { userId: gUser.id },
          });
          if (gUser.status === "INVITED") {
            const tok = randomToken();
            await tx.verificationToken.create({
              data: {
                userId: gUser.id,
                purpose: "INVITATION",
                tokenHash: sha256(tok),
                target: link.guardian.phone,
                expiresAt: new Date(Date.now() + 7 * 86_400_000),
              },
            });
            invites.push({ userId: gUser.id, token: tok });
          }
        }
      }

      await tx.student.update({
        where: { id },
        data: {
          studentNo,
          status: "ACTIVE",
          approvedAt: new Date(),
          cardIssuedAt: new Date(),
          approvedById: auth.userId,
          userId: user.id,
        },
      });
      for (const e of student.enrollments.filter(
        (e) => e.status === "WAITLISTED",
      )) {
        await this.activateEnrollment(tx, e.id, e.classId);
      }
      await audit(
        tx,
        auth,
        "student.approved",
        "Student",
        id,
        { studentNo },
        s.branchId,
      );
      await emit(
        tx,
        "student.approved",
        { studentId: id, studentNo, invites },
        `student.approved:${id}`,
      );
      return { id, studentNo };
    });
  }

  /** Activates a waitlisted enrolment only if the class has capacity (checked inside the transaction). */
  private async activateEnrollment(
    tx: Prisma.TransactionClient,
    enrollmentId: string,
    classId: string,
  ) {
    const cls = await tx.class.findUniqueOrThrow({
      where: { id: classId },
      select: { capacity: true },
    });
    const active = await tx.enrollment.count({
      where: { classId, status: "ACTIVE" },
    });
    if (active >= cls.capacity) return false;
    await tx.enrollment.update({
      where: { id: enrollmentId },
      data: { status: "ACTIVE" },
    });
    return true;
  }

  async reject(auth: AuthContext, id: string, reason: string) {
    const s = await this.access.assertStudent(auth, id, "manage");
    if (!auth.permissions.includes("students.approve"))
      throw Errors.forbidden();
    const r = await this.db.student.updateMany({
      where: { id, status: "APPLICANT" },
      data: { status: "REJECTED", rejectionReason: reason },
    });
    if (!r.count) throw Errors.conflict("NOT_PENDING");
    await audit(
      this.db,
      auth,
      "student.rejected",
      "Student",
      id,
      { reason },
      s.branchId,
    );
    // The applicant is told the application was not accepted; the internal reason is not sent.
    await emit(this.db, "student.rejected", { studentId: id, eventId: `rej-${id}` }, `student.rejected:${id}`);
    sendEventSoon(this.db, `student.rejected:${id}`);
  }

  async enroll(auth: AuthContext, studentId: string, classId: string) {
    await this.access.assertStudent(auth, studentId, "manage");
    await this.access.assertClass(auth, classId, "enrollments.manage");
    return this.db.$transaction(async (tx) => {
      const student = await tx.student.findUniqueOrThrow({
        where: { id: studentId },
      });
      if (student.status !== "ACTIVE")
        throw Errors.conflict("STUDENT_NOT_ACTIVE");
      const existing = await tx.enrollment.findUnique({
        where: { studentId_classId: { studentId, classId } },
      });
      if (
        existing &&
        (existing.status === "ACTIVE" || existing.status === "WAITLISTED")
      )
        throw Errors.conflict("ALREADY_ENROLLED");
      // Lock the class row to serialise capacity checks.
      await tx.$executeRaw`SELECT id FROM "Class" WHERE id = ${classId} FOR UPDATE`;
      const cls = await tx.class.findUniqueOrThrow({ where: { id: classId } });
      const active = await tx.enrollment.count({
        where: { classId, status: "ACTIVE" },
      });
      const status = active < cls.capacity ? "ACTIVE" : "WAITLISTED";
      const e = existing
        ? await tx.enrollment.update({
            where: { id: existing.id },
            data: { status, enrolledAt: new Date(), endedAt: null },
          })
        : await tx.enrollment.create({ data: { studentId, classId, status } });
      await audit(
        tx,
        auth,
        "enrollment.created",
        "Enrollment",
        e.id,
        { classId, status },
        cls.branchId,
      );
      if (status === "ACTIVE")
        await emit(
          tx,
          "enrollment.confirmed",
          { studentId, classId, enrollmentId: e.id },
          `enrollment.confirmed:${e.id}:${e.enrolledAt.getTime()}`,
        );
      return e;
    });
  }

  async withdrawEnrollment(
    auth: AuthContext,
    studentId: string,
    classId: string,
  ) {
    await this.access.assertStudent(auth, studentId, "manage");
    await this.access.assertClass(auth, classId, "enrollments.manage");
    await this.db.$transaction(async (tx) => {
      const r = await tx.enrollment.updateMany({
        where: { studentId, classId, status: { in: ["ACTIVE", "WAITLISTED"] } },
        data: { status: "WITHDRAWN", endedAt: new Date() },
      });
      if (!r.count) throw Errors.notFound();
      // Promote the oldest waitlisted student.
      const next = await tx.enrollment.findFirst({
        where: { classId, status: "WAITLISTED", student: { status: "ACTIVE" } },
        orderBy: { enrolledAt: "asc" },
      });
      if (next && (await this.activateEnrollment(tx, next.id, classId)))
        await emit(
          tx,
          "enrollment.confirmed",
          { studentId: next.studentId, classId, enrollmentId: next.id },
          `enrollment.confirmed:${next.id}:${Date.now()}`,
        );
      await audit(
        tx,
        auth,
        "enrollment.withdrawn",
        "Enrollment",
        `${studentId}:${classId}`,
      );
    });
  }

  async list(
    auth: AuthContext,
    q: {
      page: number;
      pageSize: number;
      q?: string;
      status?: string;
      branchId?: string;
      sort?: string;
    },
  ) {
    const where: Prisma.StudentWhereInput = {
      deletedAt: null,
      ...narrowBranch(auth, q.branchId),
      ...(q.status
        ? { status: q.status as Prisma.EnumStudentStatusFilter["equals"] }
        : {}),
      ...(q.q
        ? {
            OR: [
              { fullNameEn: { contains: q.q, mode: "insensitive" } },
              { fullNameSi: { contains: q.q } },
              { studentNo: { contains: q.q.toUpperCase() } },
            ],
          }
        : {}),
    };
    const teacher = auth.role === "TEACHER" || auth.role === "ASSISTANT_TEACHER";
    // No teacher profile must match nothing: Prisma ignores an undefined filter value.
    const teacherId = auth.teacherId ?? "-";
    if (teacher) {
      where.enrollments = {
        some: {
          status: "ACTIVE",
          class: { teachers: { some: { teacherId } } },
        },
      };
    }
    const [rows, total] = await Promise.all([
      this.db.student.findMany({
        where,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        orderBy: orderFrom(
          q.sort,
          {
            studentNo: "studentNo",
            name: "fullNameEn",
            created: "createdAt",
            status: "status",
          },
          { createdAt: "desc" },
        ),
        select: {
          id: true,
          studentNo: true,
          fullNameEn: true,
          fullNameSi: true,
          status: true,
          branchId: true,
          branch: { select: { id: true, name: true, nameSi: true } },
          grade: { select: { nameEn: true, nameSi: true } },
          createdAt: true,
          // Current classes only; teachers see just the classes they teach.
          enrollments: {
            where: {
              status: { in: ["ACTIVE", "WAITLISTED"] },
              ...(teacher
                ? { class: { teachers: { some: { teacherId } } } }
                : {}),
            },
            orderBy: { enrolledAt: "asc" },
            select: {
              status: true,
              enrolledAt: true,
              class: {
                select: {
                  id: true,
                  startDate: true,
                  durationMonths: true,
                  code: true,
                  nameEn: true,
                  nameSi: true,
                  subject: { select: { id: true, nameEn: true, nameSi: true } },
                },
              },
            },
          },
        },
      }),
      this.db.student.count({ where }),
    ]);
    return { data: rows, meta: { page: q.page, pageSize: q.pageSize, total } };
  }

  async get(auth: AuthContext, id: string) {
    await this.access.assertStudent(auth, id, "view");
    const staff = ![
      "STUDENT",
      "PARENT",
      "TEACHER",
      "ASSISTANT_TEACHER",
    ].includes(auth.role);
    const student = await this.db.student.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        studentNo: true,
        fullNameEn: true,
        fullNameSi: true,
        preferredName: true,
        dateOfBirth: true,
        school: true,
        medium: true,
        status: true,
        branch: { select: { id: true, name: true, nameSi: true } },
        grade: true,
        photoKey: true,
        photo: { select: { studentId: true } },
        // Contact details only for staff and the family.
        ...(auth.role === "TEACHER" || auth.role === "ASSISTANT_TEACHER"
          ? {}
          : {
              address: true,
              phone: true,
              email: true,
              emergencyName: true,
              emergencyPhone: true,
            }),
        ...(staff
          ? {
              guardians: { include: { guardian: true } },
              consents: { orderBy: consentDecisionOrder },
              registeredAt: true,
              approvedAt: true,
              rejectionReason: true,
            }
          : {}),
        enrollments: {
          where: { status: { in: ["ACTIVE", "WAITLISTED"] } },
          select: {
            status: true,
            enrolledAt: true,
            class: {
              select: {
                id: true,
                startDate: true,
                durationMonths: true,
                code: true,
                nameEn: true,
                nameSi: true,
                mode: true,
                subject: { select: { id: true, nameEn: true, nameSi: true } },
              },
            },
          },
        },
      },
    });
    const { photoKey, photo, ...data } = student;
    return {
      ...data,
      hasPhoto: Boolean(photoKey || photo),
      photoUrl: photoKey || photo ? `/api/v1/students/${id}/photo` : null,
    };
  }

  async updatePhoto(auth: AuthContext, id: string, file?: Upload) {
    const student = await this.access.assertStudent(auth, id, "manage");
    acceptUpload(file, STUDENT_PHOTO_DIR);
    const data = readFileSync(file!.path);
    try {
      const previousKey = await this.db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT id FROM "Student" WHERE id = ${id} FOR UPDATE`;
        const current = await tx.student.findUniqueOrThrow({
          where: { id },
          select: { photoKey: true },
        });
        await tx.studentPhoto.upsert({
          where: { studentId: id },
          create: { studentId: id, data, mimeType: file!.mimetype },
          update: { data, mimeType: file!.mimetype },
        });
        await tx.student.update({ where: { id }, data: { photoKey: null } });
        await audit(tx, auth, "student.photo_changed", "Student", id, {}, student.branchId);
        return current.photoKey;
      });
      if (previousKey) discard(storedPhotoFile(previousKey));
      discard(file);
      return { hasPhoto: true };
    } catch (error) {
      discard(file);
      throw error;
    }
  }

  async removePhoto(auth: AuthContext, id: string) {
    const student = await this.access.assertStudent(auth, id, "manage");
    const previousKey = await this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM "Student" WHERE id = ${id} FOR UPDATE`;
      const current = await tx.student.findUniqueOrThrow({
        where: { id },
        select: { photoKey: true, photo: { select: { studentId: true } } },
      });
      if (!current.photoKey && !current.photo) throw Errors.notFound();
      await tx.studentPhoto.deleteMany({ where: { studentId: id } });
      await tx.student.update({ where: { id }, data: { photoKey: null } });
      await audit(tx, auth, "student.photo_removed", "Student", id, {}, student.branchId);
      return current.photoKey;
    });
    if (previousKey) discard(storedPhotoFile(previousKey));
  }

  async getPhoto(auth: AuthContext, id: string) {
    await this.access.assertStudent(auth, id, "view");
    const student = await this.db.student.findUniqueOrThrow({
      where: { id },
      select: { photoKey: true, photo: { select: { data: true, mimeType: true } } },
    });
    if (student.photo) return { data: student.photo.data, mimeType: student.photo.mimeType };
    const photoKey = student.photoKey;
    if (!photoKey) throw Errors.notFound();
    const key = photoKey.replace(/\.\w+$/, "");
    return { data: readPrivateBytes(key), mimeType: mimeOf(photoKey) };
  }

  async update(
    auth: AuthContext,
    id: string,
    data: StudentPatch,
  ) {
    const s = await this.access.assertStudent(auth, id, "manage");
    const { branchId, ...fields } = data;
    const before = await this.db.student.findUniqueOrThrow({ where: { id } });
    const after = await this.db.student.update({ where: { id }, data: fields });
    const changed = Object.fromEntries(
      Object.keys(fields).map((k) => [
        k,
        {
          from: (before as Record<string, unknown>)[k],
          to: (after as Record<string, unknown>)[k],
        },
      ]),
    );
    await audit(
      this.db,
      auth,
      "student.updated",
      "Student",
      id,
      changed,
      s.branchId,
    );
    return after;
  }

  async setConsent(
    auth: AuthContext,
    id: string,
    type: "RECORDING",
    granted: boolean,
  ) {
    const s = await this.access.assertStudent(auth, id, "manage");
    return this.db.$transaction(async (tx) => {
      // Serialize decisions for this student so each new decision sorts after the previous one.
      await tx.$queryRaw`SELECT id FROM "Student" WHERE id = ${id} FOR UPDATE`;
      const previous = await tx.consentRecord.findFirst({
        where: { studentId: id, type },
        orderBy: consentDecisionOrder,
        select: { createdAt: true },
      });
      const decidedAt = new Date(
        Math.max(Date.now(), (previous?.createdAt.getTime() ?? 0) + 1),
      );
      const row = await tx.consentRecord.create({
        data: {
          studentId: id,
          type,
          granted,
          grantedById: auth.userId,
          createdAt: decidedAt,
          revokedAt: granted ? null : decidedAt,
        },
      });
      await audit(
        tx,
        auth,
        granted ? "student.consent_granted" : "student.consent_revoked",
        "ConsentRecord",
        row.id,
        { studentId: id, type, granted },
        s.branchId,
      );
      return row;
    });
  }

  async setStatus(
    auth: AuthContext,
    id: string,
    status: "SUSPENDED" | "ACTIVE" | "WITHDRAWN" | "ALUMNI",
    reason?: string,
  ) {
    const s = await this.access.assertStudent(auth, id, "manage");
    const cur = await this.db.student.findUniqueOrThrow({ where: { id } });
    if (!cur.studentNo) throw Errors.conflict("NOT_APPROVED");
    await this.db.$transaction(async (tx) => {
      await tx.student.update({ where: { id }, data: { status } });
      if (cur.userId)
        await tx.user.update({
          where: { id: cur.userId },
          data: {
            status:
              status === "ACTIVE"
                ? "ACTIVE"
                : status === "ALUMNI"
                  ? "ACTIVE"
                  : "SUSPENDED",
          },
        });
      if (status === "WITHDRAWN")
        await tx.enrollment.updateMany({
          where: { studentId: id, status: { in: ["ACTIVE", "WAITLISTED"] } },
          data: { status: "WITHDRAWN", endedAt: new Date() },
        });
      await audit(
        tx,
        auth,
        "student.status_changed",
        "Student",
        id,
        { from: cur.status, to: status, reason },
        s.branchId,
      );
    });
  }

  /**
   * Remove a student from the active lists. This is a soft delete: payments, attendance, results and the
   * audit trail are kept, the student number is never reused, the login is suspended and enrolments end.
   * The student no longer appears in lists, ID cards or scanning.
   */
  async remove(auth: AuthContext, id: string, reason: string) {
    const s = await this.access.assertStudent(auth, id, "manage");
    const cur = await this.db.student.findUniqueOrThrow({ where: { id } });
    if (cur.deletedAt) throw Errors.notFound();
    await this.db.$transaction(async (tx) => {
      await tx.student.update({
        where: { id },
        data: { deletedAt: new Date(), status: cur.studentNo ? "WITHDRAWN" : "REJECTED", ...(cur.studentNo ? {} : { rejectionReason: reason }) },
      });
      if (cur.userId) await tx.user.update({ where: { id: cur.userId }, data: { status: "SUSPENDED" } });
      await tx.enrollment.updateMany({
        where: { studentId: id, status: { in: ["ACTIVE", "WAITLISTED"] } },
        data: { status: "WITHDRAWN", endedAt: new Date() },
      });
      await audit(tx, auth, "student.removed", "Student", id, { from: cur.status, studentNo: cur.studentNo, reason }, s.branchId);
    });
  }
}
