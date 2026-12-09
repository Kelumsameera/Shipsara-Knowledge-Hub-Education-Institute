import { existsSync, unlinkSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import type { AuthContext, PrismaService } from "../src/common/core";
import { DocumentsController } from "../src/modules/documents/documents.controller";

const auth: AuthContext = {
  userId: "staff-id",
  sessionId: "session-id",
  role: "INSTITUTE_ADMIN",
  branchIds: ["branch-id"],
  permissions: ["documents.view"],
};

describe("private document asset delivery", () => {
  it("stores uploaded artwork in the database instead of retaining a local file", async () => {
    const data = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const filePath = path.join(tmpdir(), `skh-artwork-${randomUUID()}.png`);
    writeFileSync(filePath, data);
    const create = vi.fn().mockResolvedValue({
      id: "asset-id",
      name: "front.png",
      assetType: "IMAGE",
      mimeType: "image/png",
      size: data.byteLength,
      branchId: "branch-id",
    });
    const db = {
      documentAsset: { create },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    } as unknown as PrismaService;

    try {
      const result = await new DocumentsController(db).uploadAsset(auth, {
        path: filePath,
        mimetype: "image/png",
        size: data.byteLength,
        originalname: "front.png",
      });

      expect(create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          data,
          mimeType: "image/png",
          storageKey: null,
        }),
      });
      expect(result.data).toMatchObject({ id: "asset-id", url: "/api/v1/admin/documents/assets/asset-id/file" });
      expect(existsSync(filePath)).toBe(false);
    } finally {
      if (existsSync(filePath)) unlinkSync(filePath);
    }
  });

  it("serves database-backed artwork inline and marks it private", async () => {
    const data = Buffer.from("image-data");
    const db = {
      documentAsset: {
        findFirst: vi.fn().mockResolvedValue({
          data,
          name: "front.png",
          mimeType: "image/png",
        }),
      },
    } as unknown as PrismaService;
    const controller = new DocumentsController(db);
    const set = vi.fn();
    const send = vi.fn();
    const response = { set, send } as unknown as Parameters<typeof controller.assetFile>[2];

    await controller.assetFile(auth, "asset-id", response);

    expect(set).toHaveBeenCalledWith(expect.objectContaining({
      "Content-Type": "image/png",
      "Content-Length": String(data.byteLength),
      "Cache-Control": "private, no-store",
    }));
    expect(send).toHaveBeenCalledWith(data);
  });

  it("renders a two-page student PDF even when legacy disk artwork or photo files are missing", async () => {
    const db = {
      documentTemplate: {
        findFirst: vi.fn().mockResolvedValue({
          id: "tpl-id",
          name: "IT",
          branchId: null,
          widthMm: 85.6,
          heightMm: 53.98,
          definition: {
            background: "#FFFFFF",
            elements: [
              { kind: "image", x: 0, y: 0, w: 85.6, h: 53.98, assetId: "missing-asset-id" },
              { kind: "photo", x: 3, y: 15, w: 16, h: 24, binding: "student.photo" },
              { kind: "text", x: 26, y: 15, w: 40, h: 8, binding: "student.fullName" },
              { kind: "qr", x: 70, y: 19, w: 12, h: 12, binding: "student.attendanceQr" },
            ],
            backElements: [
              { kind: "image", x: 0, y: 0, w: 85.6, h: 53.98, assetId: "missing-back-id" },
            ],
          },
        }),
      },
      systemSetting: { findUnique: vi.fn().mockResolvedValue(null) },
      student: {
        findFirst: vi.fn().mockResolvedValue({
          id: "student-id",
          branchId: "branch-id",
          studentNo: "SKH-2026-000001",
          fullNameEn: "Sample Student",
          fullNameSi: null,
          preferredName: null,
          qrSecret: "opaque-secret",
          photoKey: "student-photos/missing-on-disk.jpeg",
          photo: null,
          grade: { nameEn: "Grade 10", nameSi: null },
          branch: { name: "Main", nameSi: null },
        }),
      },
      documentAsset: {
        findMany: vi.fn().mockResolvedValue([
          { id: "missing-asset-id", storageKey: "document-assets/gone-front", mimeType: "image/png", data: null },
          { id: "missing-back-id", storageKey: "document-assets/gone-back", mimeType: "image/png", data: null },
        ]),
      },
    } as unknown as PrismaService;

    const chunks: Buffer[] = [];
    const stream = new PassThrough();
    stream.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    const res = Object.assign(stream, {
      status: vi.fn().mockImplementation(() => res),
      set: vi.fn().mockImplementation(() => res),
    });

    await new DocumentsController(db).studentPdf(
      auth,
      "tpl-id",
      "student-id",
      "both",
      res as unknown as Parameters<DocumentsController["studentPdf"]>[4],
    );

    const pdf = Buffer.concat(chunks);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.set).toHaveBeenCalledWith(expect.objectContaining({
      "Content-Type": "application/pdf",
      "Cache-Control": "private, no-store",
    }));
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });
});
