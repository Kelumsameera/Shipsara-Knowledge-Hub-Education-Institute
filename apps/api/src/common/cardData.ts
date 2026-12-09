import { resolveContact } from '@skh/config';
import type { CardData } from '@skh/config';
import type { Prisma } from '@skh/database';
import { getSetting } from './settings';

/** Student columns needed for every ID card output (preview, bulk print, PDF). */
export const CARD_STUDENT_SELECT = {
  id: true, branchId: true, studentNo: true, fullNameEn: true, fullNameSi: true, preferredName: true, qrSecret: true,
  photoKey: true, photo: { select: { studentId: true } },
  approvedAt: true, cardIssuedAt: true, emergencyName: true, emergencyPhone: true,
  branch: { select: { id: true, name: true, nameSi: true, phone: true, address: true } },
  grade: { select: { nameEn: true, nameSi: true } },
  // Primary guardian first; restricted guardians are never printed.
  guardians: {
    where: { restricted: false },
    orderBy: [{ isPrimary: 'desc' }, { id: 'asc' }],
    take: 1,
    select: { relation: true, guardian: { select: { fullName: true, phone: true } } },
  },
} satisfies Prisma.StudentSelect;

type CardStudent = {
  fullNameEn: string; fullNameSi: string | null; preferredName: string | null; studentNo: string | null;
  approvedAt: Date | null; cardIssuedAt: Date | null; emergencyName: string | null; emergencyPhone: string | null;
  branch: { name: string; nameSi: string | null; phone: string | null; address: string | null };
  grade: { nameEn: string; nameSi: string | null } | null;
  guardians: { relation: string; guardian: { fullName: string; phone: string } }[];
};

export type InstituteContact = { phone?: string; email?: string; address?: string; addressSi?: string };

export async function loadInstituteContact(db: Parameters<typeof getSetting>[0]): Promise<InstituteContact> {
  const c = await getSetting(db, 'institute.contact');
  // Same resolution as the website and email footer (packages/config).
  const r = resolveContact(c);
  return { phone: r.phone, email: r.email, address: r.address, addressSi: r.addressSi };
}

export function toCardData(s: CardStudent, inst: InstituteContact): CardData {
  const g = s.guardians?.[0];
  return {
    fullNameEn: s.fullNameEn, fullNameSi: s.fullNameSi, preferredName: s.preferredName, studentNo: s.studentNo,
    grade: s.grade, branch: s.branch,
    approvedAt: s.approvedAt, cardIssuedAt: s.cardIssuedAt,
    guardian: g ? { name: g.guardian.fullName, relationship: g.relation, phone: g.guardian.phone } : null,
    emergency: { name: s.emergencyName, phone: s.emergencyPhone },
    institute: { name: 'SIPSARA KNOWLEDGE HUB', ...inst },
  };
}
