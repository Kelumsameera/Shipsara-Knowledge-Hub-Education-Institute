import { describe, expect, it } from 'vitest';
import { CARD_FIELDS, SENSITIVE_CARD_FIELDS, cardDate, cardElementText, cardExpiry, hiddenCardFields, resolveCardField, type CardData } from '@skh/config';

const data: CardData = {
  fullNameEn: 'Test Student', fullNameSi: 'පරීක්ෂණ සිසුවා', preferredName: null, studentNo: 'SKH-2026-000099',
  grade: { nameEn: 'Grade 10', nameSi: '10 ශ්‍රේණිය' },
  branch: { name: 'Main Branch', nameSi: 'ප්‍රධාන ශාඛාව', phone: '0771111111', address: 'Branch Rd' },
  approvedAt: '2026-01-15T03:00:00Z', cardIssuedAt: '2026-02-01T03:00:00Z',
  guardian: { name: 'Parent Person', relationship: 'MOTHER', phone: '0772222222' },
  emergency: { name: null, phone: null },
  institute: { name: 'SIPSARA KNOWLEDGE HUB', phone: '0773333333', email: 'info@example.lk' },
};

describe('ID card dynamic fields', () => {
  it('resolves student, guardian and branch fields from real data', () => {
    expect(resolveCardField('student.fullName', data, 'en')).toBe('Test Student');
    expect(resolveCardField('student.fullName', data, 'si')).toBe('පරීක්ෂණ සිසුවා');
    expect(resolveCardField('student.studentId', data, 'en')).toBe('SKH-2026-000099');
    expect(resolveCardField('student.grade', data, 'si')).toBe('10 ශ්‍රේණිය');
    expect(resolveCardField('guardian.name', data, 'en')).toBe('Parent Person');
    expect(resolveCardField('guardian.relationship', data, 'en')).toBe('Mother');
    expect(resolveCardField('guardian.relationship', data, 'si')).toBe('මව');
    expect(resolveCardField('institute.contact', data, 'en')).toBe('0773333333 · info@example.lk');
  });

  it('emergency contact falls back to the primary guardian', () => {
    expect(resolveCardField('emergency.name', data, 'en')).toBe('Parent Person');
    expect(resolveCardField('emergency.phone', data, 'en')).toBe('0772222222');
    expect(resolveCardField('emergency.phone', { ...data, emergency: { phone: '0779999999' } }, 'en')).toBe('0779999999');
  });

  it('dates are Asia/Colombo and expiry is 12 months after issue', () => {
    expect(resolveCardField('student.enrolledDate', data, 'en')).toBe('2026-01-15');
    expect(resolveCardField('card.issueDate', data, 'en')).toBe('2026-02-01');
    expect(resolveCardField('card.expiryDate', data, 'en')).toBe('2027-02-01');
    expect(cardDate('2026-03-31T20:00:00Z')).toBe('2026-04-01'); // 01:30 next day in Colombo
    expect(cardExpiry(null)).toBeNull();
    // Issue date falls back to approval date for cards approved before cardIssuedAt existed.
    expect(resolveCardField('card.issueDate', { ...data, cardIssuedAt: null }, 'en')).toBe('2026-01-15');
  });

  it('never shows the design sample text for a bound field with no value', () => {
    const noGuardian = { ...data, guardian: null, emergency: null };
    expect(cardElementText({ binding: 'guardian.name', text: 'Sample Guardian' }, noGuardian, 'en')).toBe('');
    expect(cardElementText({ binding: 'emergency.phone', text: 'Institute verified contact' }, noGuardian, 'en')).toBe('');
    expect(cardElementText({ text: 'STUDENT ID CARD' }, data, 'en')).toBe('STUDENT ID CARD');
    expect(cardElementText({ binding: 'student.attendanceQr', text: 'x' }, data, 'en')).toBe('');
  });

  it('hidden sensitive fields are blank on printed cards', () => {
    const hidden = hiddenCardFields({ hiddenFields: ['guardian.phone', 'student.fullName', 42] });
    expect(hidden).toEqual(['guardian.phone']); // non-sensitive and junk entries are ignored
    expect(resolveCardField('guardian.phone', data, 'en', hidden)).toBe('');
    expect(resolveCardField('guardian.name', data, 'en', hidden)).toBe('Parent Person');
    expect(hiddenCardFields(null)).toEqual([]);
  });

  it('every sensitive field is a selectable field and unknown bindings are left to the caller', () => {
    for (const k of SENSITIVE_CARD_FIELDS) expect(CARD_FIELDS.some((f) => f.key === k)).toBe(true);
    expect(resolveCardField('student.photo', data, 'en')).toBeNull();
    expect(resolveCardField(undefined, data, 'en')).toBeNull();
  });
});
