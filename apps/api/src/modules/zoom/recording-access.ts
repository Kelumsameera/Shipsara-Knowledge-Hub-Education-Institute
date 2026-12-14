import type { PrismaClient } from '@skh/database';
import { consentDecisionOrder } from '../../common/recording-consent';

/**
 * True when a student who was in the class by the time of this session has refused or withdrawn recording consent.
 * A missing decision does not count here: one newly enrolled student must not hide every older recording.
 */
export async function recordingRefused(db: Pick<PrismaClient, 'enrollment'>, classId: string, sessionEnd: Date) {
  const rows = await db.enrollment.findMany({
    where: { classId, status: { not: 'WAITLISTED' }, enrolledAt: { lte: sessionEnd }, OR: [{ endedAt: null }, { endedAt: { gte: sessionEnd } }] },
    select: { student: { select: { consents: { where: { type: 'RECORDING' }, orderBy: consentDecisionOrder, take: 1, select: { granted: true, revokedAt: true } } } } },
  });
  return rows.some(({ student }) => student.consents.some((c) => !c.granted || c.revokedAt !== null));
}
