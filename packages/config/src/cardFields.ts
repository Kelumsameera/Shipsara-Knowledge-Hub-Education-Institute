/**
 * Student ID card dynamic fields. One resolver shared by the designer, the on-screen preview,
 * browser printing, bulk printing and the server-side PDF so every output shows the same data.
 * A bound element never falls back to its design-time sample text on a real student's card.
 */

export type CardFieldKey =
  | 'student.fullName' | 'student.fullNameSi' | 'student.preferredName' | 'student.studentId'
  | 'student.grade' | 'student.branch' | 'student.gradeBranch' | 'student.enrolledDate'
  | 'guardian.name' | 'guardian.relationship' | 'guardian.phone'
  | 'emergency.name' | 'emergency.phone'
  | 'card.issueDate' | 'card.expiryDate'
  | 'institute.name' | 'institute.phone' | 'institute.email' | 'institute.address' | 'institute.contact'
  | 'branch.phone' | 'branch.address';

/** Fields that reveal guardian / family contact details. Administrators can hide each per template. */
export const SENSITIVE_CARD_FIELDS: CardFieldKey[] = ['guardian.name', 'guardian.relationship', 'guardian.phone', 'emergency.name', 'emergency.phone'];

export const CARD_FIELDS: { key: CardFieldKey; en: string; si: string; sample: string }[] = [
  { key: 'student.fullName', en: 'Student full name', si: 'සිසුවාගේ සම්පූර්ණ නම', sample: 'Student Full Name' },
  { key: 'student.fullNameSi', en: 'Student name (Sinhala)', si: 'සිසුවාගේ නම (සිංහල)', sample: 'සිසු නම' },
  { key: 'student.preferredName', en: 'Preferred name', si: 'භාවිත නම', sample: 'Preferred Name' },
  { key: 'student.studentId', en: 'Student ID', si: 'සිසු අංකය', sample: 'SKH-0000-000000' },
  { key: 'student.grade', en: 'Grade', si: 'ශ්‍රේණිය', sample: 'Grade' },
  { key: 'student.branch', en: 'Branch', si: 'ශාඛාව', sample: 'Branch' },
  { key: 'student.gradeBranch', en: 'Grade and branch', si: 'ශ්‍රේණිය සහ ශාඛාව', sample: 'Grade\nBranch' },
  { key: 'student.enrolledDate', en: 'Enrollment date', si: 'ඇතුළත් වූ දිනය', sample: 'YYYY-MM-DD' },
  { key: 'guardian.name', en: 'Primary guardian name', si: 'ප්‍රධාන භාරකරුගේ නම', sample: 'Guardian Name' },
  { key: 'guardian.relationship', en: 'Guardian relationship', si: 'භාරකරුගේ සම්බන්ධතාව', sample: 'Relationship' },
  { key: 'guardian.phone', en: 'Guardian phone', si: 'භාරකරුගේ දුරකථනය', sample: '07X XXX XXXX' },
  { key: 'emergency.name', en: 'Emergency contact name', si: 'හදිසි සම්බන්ධතා නම', sample: 'Emergency Contact' },
  { key: 'emergency.phone', en: 'Emergency contact number', si: 'හදිසි දුරකථන අංකය', sample: '07X XXX XXXX' },
  { key: 'card.issueDate', en: 'Card issue date', si: 'නිකුත් කළ දිනය', sample: 'YYYY-MM-DD' },
  { key: 'card.expiryDate', en: 'Card expiry date', si: 'කල් ඉකුත් වන දිනය', sample: 'YYYY-MM-DD' },
  { key: 'institute.name', en: 'Institute name', si: 'ආයතනයේ නම', sample: 'SIPSARA KNOWLEDGE HUB' },
  { key: 'institute.phone', en: 'Institute phone', si: 'ආයතන දුරකථනය', sample: 'Institute phone' },
  { key: 'institute.email', en: 'Institute email', si: 'ආයතන ඊමේල්', sample: 'Institute email' },
  { key: 'institute.address', en: 'Institute address', si: 'ආයතන ලිපිනය', sample: 'Institute address' },
  { key: 'institute.contact', en: 'Institute contact (phone · email)', si: 'ආයතන සම්බන්ධතා', sample: 'Phone · Email' },
  { key: 'branch.phone', en: 'Branch phone', si: 'ශාඛා දුරකථනය', sample: 'Branch phone' },
  { key: 'branch.address', en: 'Branch address', si: 'ශාඛා ලිපිනය', sample: 'Branch address' },
];

/** Card validity: issue date + this many months. */
export const CARD_VALIDITY_MONTHS = 12;

export interface CardData {
  fullNameEn: string; fullNameSi?: string | null; preferredName?: string | null; studentNo?: string | null;
  grade?: { nameEn?: string | null; nameSi?: string | null } | null;
  branch?: { name?: string | null; nameSi?: string | null; phone?: string | null; address?: string | null } | null;
  approvedAt?: string | Date | null;
  cardIssuedAt?: string | Date | null;
  guardian?: { name?: string | null; relationship?: string | null; phone?: string | null } | null;
  emergency?: { name?: string | null; phone?: string | null } | null;
  institute?: { name?: string | null; phone?: string | null; email?: string | null; address?: string | null; addressSi?: string | null } | null;
}

const RELATION: Record<string, { en: string; si: string }> = {
  MOTHER: { en: 'Mother', si: 'මව' }, FATHER: { en: 'Father', si: 'පියා' },
  GUARDIAN: { en: 'Guardian', si: 'භාරකරු' }, OTHER: { en: 'Guardian', si: 'භාරකරු' },
};

/** Date in Asia/Colombo as YYYY-MM-DD; '' when missing or invalid. */
export function cardDate(v: string | Date | null | undefined): string {
  if (!v) return '';
  const d = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function cardExpiry(issued: string | Date | null | undefined): Date | null {
  if (!issued) return null;
  const d = new Date(issued instanceof Date ? issued.getTime() : issued);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCMonth(d.getUTCMonth() + CARD_VALIDITY_MONTHS);
  return d;
}

export function isCardField(binding: unknown): binding is CardFieldKey {
  return typeof binding === 'string' && CARD_FIELDS.some((f) => f.key === binding);
}

/**
 * Resolve a bound field for a real student. Returns '' when the value is missing or hidden,
 * and null only for bindings this resolver does not handle (photo, QR, unknown).
 */
export function resolveCardField(binding: string | undefined, data: CardData, locale: string, hidden: readonly string[] = []): string | null {
  if (!binding || !isCardField(binding)) return null;
  if (hidden.includes(binding)) return '';
  const si = locale === 'si';
  const s = (v: string | null | undefined) => (v ?? '').trim();
  const grade = si ? s(data.grade?.nameSi) || s(data.grade?.nameEn) : s(data.grade?.nameEn);
  const branch = si ? s(data.branch?.nameSi) || s(data.branch?.name) : s(data.branch?.name);
  const issued = data.cardIssuedAt ?? data.approvedAt ?? null;
  switch (binding) {
    case 'student.fullName': return si ? s(data.fullNameSi) || s(data.fullNameEn) : s(data.fullNameEn);
    case 'student.fullNameSi': return s(data.fullNameSi) || s(data.fullNameEn);
    case 'student.preferredName': return s(data.preferredName) || s(data.fullNameEn);
    case 'student.studentId': return s(data.studentNo);
    case 'student.grade': return grade;
    case 'student.branch': return branch;
    case 'student.gradeBranch': return [grade, branch].filter(Boolean).join('\n');
    case 'student.enrolledDate': return cardDate(data.approvedAt);
    case 'guardian.name': return s(data.guardian?.name);
    case 'guardian.relationship': {
      const r = data.guardian?.relationship ? RELATION[data.guardian.relationship] : undefined;
      return r ? (si ? r.si : r.en) : '';
    }
    case 'guardian.phone': return s(data.guardian?.phone);
    case 'emergency.name': return s(data.emergency?.name) || s(data.guardian?.name);
    case 'emergency.phone': return s(data.emergency?.phone) || s(data.guardian?.phone);
    case 'card.issueDate': return cardDate(issued);
    case 'card.expiryDate': return cardDate(cardExpiry(issued));
    case 'institute.name': return s(data.institute?.name) || 'SIPSARA KNOWLEDGE HUB';
    case 'institute.phone': return s(data.institute?.phone) || s(data.branch?.phone);
    case 'institute.email': return s(data.institute?.email);
    case 'institute.address': return si ? s(data.institute?.addressSi) || s(data.institute?.address) : s(data.institute?.address);
    case 'institute.contact': return [s(data.institute?.phone) || s(data.branch?.phone), s(data.institute?.email)].filter(Boolean).join(' · ');
    case 'branch.phone': return s(data.branch?.phone);
    case 'branch.address': return s(data.branch?.address);
  }
  return '';
}

/** Text for one element on a real card: bound fields never show the design-time sample text. */
export function cardElementText(el: { binding?: string; text?: string }, data: CardData, locale: string, hidden: readonly string[] = []): string {
  if (el.binding === 'student.attendanceQr' || el.binding === 'student.photo') return '';
  const v = resolveCardField(el.binding, data, locale, hidden);
  return v !== null ? v : el.binding ? '' : (el.text ?? '');
}

/** Template definition's list of hidden sensitive fields (sanitised). */
export function hiddenCardFields(definition: unknown): string[] {
  const h = (definition as { hiddenFields?: unknown } | null)?.hiddenFields;
  return Array.isArray(h) ? h.filter((x): x is string => typeof x === 'string' && (SENSITIVE_CARD_FIELDS as string[]).includes(x)) : [];
}
