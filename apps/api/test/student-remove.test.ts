import { describe, expect, it, vi } from "vitest";
import type { AuthContext, PrismaService } from "../src/common/core";
import type { AccessService } from "../src/common/access.service";
import { StudentsService } from "../src/modules/students/students.service";

const auth: AuthContext = {
  userId: "admin-id",
  sessionId: "session-id",
  role: "INSTITUTE_ADMIN",
  branchIds: ["branch-id"],
  permissions: ["students.read", "students.manage"],
};

function setup(student: Record<string, unknown>) {
  const tx = {
    student: { update: vi.fn().mockResolvedValue({}) },
    user: { update: vi.fn().mockResolvedValue({}) },
    enrollment: { updateMany: vi.fn().mockResolvedValue({ count: 2 }) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  };
  const db = {
    student: { findUniqueOrThrow: vi.fn().mockResolvedValue(student) },
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  } as unknown as PrismaService;
  const assertStudent = vi.fn().mockResolvedValue({ id: "student-id", branchId: "branch-id" });
  return { service: new StudentsService(db, { assertStudent } as unknown as AccessService), tx, assertStudent };
}

describe("removing a student", () => {
  it("soft-deletes an approved student, suspends the login, ends enrolments and audits with the reason", async () => {
    const { service, tx, assertStudent } = setup({ id: "student-id", studentNo: "SKH-2026-000009", userId: "user-id", status: "ACTIVE", deletedAt: null });
    await service.remove(auth, "student-id", "Left the institute");
    expect(assertStudent).toHaveBeenCalledWith(auth, "student-id", "manage");
    expect(tx.student.update).toHaveBeenCalledWith({ where: { id: "student-id" }, data: expect.objectContaining({ deletedAt: expect.any(Date), status: "WITHDRAWN" }) });
    expect(tx.user.update).toHaveBeenCalledWith({ where: { id: "user-id" }, data: { status: "SUSPENDED" } });
    expect(tx.enrollment.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "WITHDRAWN" }) }));
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "student.removed", resourceId: "student-id" }) }));
  });

  it("marks a removed applicant as rejected with the reason and needs no login change", async () => {
    const { service, tx } = setup({ id: "student-id", studentNo: null, userId: null, status: "APPLICANT", deletedAt: null });
    await service.remove(auth, "student-id", "Duplicate application");
    expect(tx.student.update).toHaveBeenCalledWith({ where: { id: "student-id" }, data: expect.objectContaining({ status: "REJECTED", rejectionReason: "Duplicate application" }) });
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it("refuses a student that is already removed", async () => {
    const { service, tx } = setup({ id: "student-id", studentNo: "SKH-2026-000009", userId: null, status: "WITHDRAWN", deletedAt: new Date() });
    await expect(service.remove(auth, "student-id", "again")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(tx.student.update).not.toHaveBeenCalled();
  });
});
