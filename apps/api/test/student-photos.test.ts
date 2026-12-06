import { existsSync, unlinkSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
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

  it("returns durable photo bytes only after checking student access", async () => {
    const data = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    const { service, assertStudent, findUniqueOrThrow } = setup({
      photoKey: null,
      photo: { data, mimeType: "image/png" },
    });

    await expect(service.getPhoto(auth, "student-id")).resolves.toEqual({
      data,
      mimeType: "image/png",
    });
    expect(assertStudent).toHaveBeenCalledWith(auth, "student-id", "view");
    expect(findUniqueOrThrow).toHaveBeenCalledWith({
      where: { id: "student-id" },
      select: { photoKey: true, photo: { select: { data: true, mimeType: true } } },
    });
  });

  it("persists an uploaded photo in the database and removes the temporary file", async () => {
    const data = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const filePath = path.join(tmpdir(), `skh-photo-${randomUUID()}.png`);
    writeFileSync(filePath, data);
    const studentPhotoUpsert = vi.fn().mockResolvedValue({});
    const studentUpdate = vi.fn().mockResolvedValue({});
    const tx = {
      $executeRaw: vi.fn(),
      student: {
        findUniqueOrThrow: vi.fn().mockResolvedValue({ photoKey: null }),
        update: studentUpdate,
      },
      studentPhoto: { upsert: studentPhotoUpsert },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };
    const db = {
      $transaction: vi.fn((work: (transaction: typeof tx) => Promise<unknown>) => work(tx)),
    } as unknown as PrismaService;
    const access = {
      assertStudent: vi.fn().mockResolvedValue({ id: "student-id", branchId: "branch-id" }),
    } as unknown as AccessService;

    try {
      const result = await new StudentsService(db, access).updatePhoto(auth, "student-id", {
        path: filePath,
        mimetype: "image/png",
        size: data.byteLength,
        originalname: "student.png",
      });

      expect(result).toEqual({ hasPhoto: true });
      expect(studentPhotoUpsert).toHaveBeenCalledWith({
        where: { studentId: "student-id" },
        create: { studentId: "student-id", data, mimeType: "image/png" },
        update: { data, mimeType: "image/png" },
      });
      expect(studentUpdate).toHaveBeenCalledWith({
        where: { id: "student-id" },
        data: { photoKey: null },
      });
      expect(existsSync(filePath)).toBe(false);
    } finally {
      if (existsSync(filePath)) unlinkSync(filePath);
    }
  });
});
