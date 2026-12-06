import type { PrismaClient } from "@skh/database";
import { describe, expect, it, vi } from "vitest";
import { classHasRecordingConsent } from "../src/common/recording-consent";

const grant = { granted: true, revokedAt: null };
const revoke = { granted: false, revokedAt: new Date() };

function withDecisions(...decisions: (typeof grant | typeof revoke | null)[]) {
  const findMany = vi
    .fn()
    .mockResolvedValue(
      decisions.map((latest) => ({
        student: { consents: latest ? [latest] : [] },
      })),
    );
  const db = { enrollment: { findMany } } as unknown as Pick<
    PrismaClient,
    "enrollment"
  >;
  return { findMany, eligible: () => classHasRecordingConsent(db, "class-id") };
}

describe("class recording consent", () => {
  it("checks the latest decision before looking at whether consent was granted", async () => {
    const { findMany, eligible } = withDecisions(grant, revoke);
    await expect(eligible()).resolves.toBe(false);
    expect(findMany).toHaveBeenCalledWith({
      where: { classId: "class-id", status: "ACTIVE" },
      select: {
        student: {
          select: {
            consents: {
              where: { type: "RECORDING" },
              orderBy: [
                { createdAt: "desc" },
                { granted: "asc" },
                { revokedAt: { sort: "desc", nulls: "last" } },
              ],
              take: 1,
              select: { granted: true, revokedAt: true },
            },
          },
        },
      },
    });
  });

  it("requires a current grant from every enrollee and rejects empty classes", async () => {
    await expect(withDecisions(grant, grant).eligible()).resolves.toBe(true);
    await expect(withDecisions(grant, null).eligible()).resolves.toBe(false);
    await expect(withDecisions().eligible()).resolves.toBe(false);
  });
});
