import { describe, expect, it, vi } from "vitest";
import type { AuthContext, PrismaService } from "../src/common/core";
import type { AccessService } from "../src/common/access.service";
import { StudentsService } from "../src/modules/students/students.service";

const auth: AuthContext = {
  userId: "staff-id",
  sessionId: "session-id",
  role: "INSTITUTE_ADMIN",
  branchIds: ["branch-id"],
  permissions: ["students.read", "students.manage"],
};

function setup(student: unknown) {
  const findUniqueOrThrow = vi.fn().mockResolvedValue(student);
  const db = { student: { findUniqueOrThrow } } as unknown as PrismaService;
  const assertStudent = vi.fn().mockResolvedValue({ id: "student-id", branchId: "branch-id" });
  const access = { assertStudent } as unknown as AccessService;
  return { service: new StudentsService(db, access), assertStudent, findUniqueOrThrow };
}

describe("student photo access", () => {
  it("returns an authenticated photo route without exposing the private storage key", async () => {
    const { service, assertStudent } = setup({
      id: "student-id",
      photoKey: "student-photos/random-token.jpg",
      fullNameEn: "Sample Student",
    });

    const result = await service.get(auth, "student-id");

    expect(assertStudent).toHaveBeenCalledWith(auth, "student-id", "view");
    expect(result).toMatchObject({
      id: "student-id",
      hasPhoto: true,
      photoUrl: "/api/v1/students/student-id/photo",
    });
    expect(result).not.toHaveProperty("photoKey");
  });

  it("checks object access before resolving a private photo key", async () => {
    const { service, assertStudent, findUniqueOrThrow } = setup(null);
    assertStudent.mockRejectedValue(new Error("FORBIDDEN"));

    await expect(service.getPhoto(auth, "outside-scope")).rejects.toThrow("FORBIDDEN");
    expect(findUniqueOrThrow).not.toHaveBeenCalled();
  });
});
