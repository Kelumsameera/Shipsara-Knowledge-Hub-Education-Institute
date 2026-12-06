import { existsSync, unlinkSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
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
});
