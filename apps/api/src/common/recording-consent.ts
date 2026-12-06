import type { Prisma, PrismaClient } from "@skh/database";

// These rows are decisions. At the same timestamp, a denial takes precedence.
export const consentDecisionOrder: Prisma.ConsentRecordOrderByWithRelationInput[] =
  [
    { createdAt: "desc" },
    { granted: "asc" },
    { revokedAt: { sort: "desc", nulls: "last" } },
  ];

export async function classHasRecordingConsent(
  db: Pick<PrismaClient, "enrollment">,
  classId: string,
) {
  const enrollments = await db.enrollment.findMany({
    where: { classId, status: "ACTIVE" },
    select: {
      student: {
        select: {
          consents: {
            where: { type: "RECORDING" },
            orderBy: consentDecisionOrder,
            take: 1,
            select: { granted: true, revokedAt: true },
          },
        },
      },
    },
  });
  return (
    enrollments.length > 0 &&
    enrollments.every(({ student }) => {
      const latest = student.consents[0];
      return latest?.granted === true && latest.revokedAt === null;
    })
  );
}
