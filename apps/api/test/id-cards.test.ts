import { describe, expect, it, vi } from 'vitest';
import type { PrismaService, AuthContext } from '../src/common/core';
import { IdCardsController } from '../src/modules/portal/records.controller';

const auth: AuthContext = {
  userId: 'actor-id',
  sessionId: 'session-id',
  role: 'INSTITUTE_ADMIN',
  branchIds: ['branch-id'],
  permissions: ['students.manage'],
};

function controllerFor(student: unknown, list: unknown[] = []) {
  const findFirst = vi.fn().mockResolvedValue(student);
  const findMany = vi.fn().mockResolvedValue(list);
  const auditCreate = vi.fn().mockResolvedValue({});
  const db = {
    student: { findFirst, findMany },
    auditLog: { create: auditCreate },
    systemSetting: { findUnique: vi.fn().mockResolvedValue({ value: { phone: '+94773333333', email: 'info@example.lk' } }) },
  } as unknown as PrismaService;
  return { controller: new IdCardsController(db), findFirst, findMany, auditCreate };
}

describe('student ID card preview', () => {
  it('returns an opaque QR credential, omits the secret and audits preview separately from printing', async () => {
    const { controller, findFirst, auditCreate } = controllerFor({
      id: 'student-id',
      branchId: 'branch-id',
      studentNo: 'SKH-2026-000001',
      fullNameEn: 'Sample Student',
      fullNameSi: null,
      preferredName: null,
      qrSecret: 'opaque-card-secret',
      photoKey: 'student-photos/private-file.jpg',
      branch: { name: 'Main', nameSi: null },
      grade: { nameEn: 'Grade 10', nameSi: null },
      approvedAt: new Date('2026-01-15T03:00:00Z'), cardIssuedAt: null, emergencyName: null, emergencyPhone: null,
      guardians: [{ relation: 'FATHER', guardian: { fullName: 'Card Parent', phone: '0772222222' } }],
    });

    const result = await controller.preview(auth, 'student-id');
    // Live card data for the back side; raw guardian rows and emergency columns are not echoed.
    expect(result.data.cardData).toMatchObject({ guardian: { name: 'Card Parent', relationship: 'FATHER', phone: '0772222222' }, institute: { phone: '+94773333333' } });
    expect(result.data).not.toHaveProperty('guardians');

    expect(result.data).toMatchObject({
      id: 'student-id',
      studentNo: 'SKH-2026-000001',
      qr: 'C1.opaque-card-secret',
    });
    expect(result.data).not.toHaveProperty('qrSecret');
    expect(result.data).not.toHaveProperty('photoKey');
    expect(result.data.photoUrl).toBe('/api/v1/admin/id-cards/student-id/photo');
    expect(result.data).not.toHaveProperty('branchId');
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        status: 'ACTIVE',
        deletedAt: null,
        branchId: { in: ['branch-id'] },
      }),
    }));
    expect(auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'idcard.previewed', resource: 'Student', resourceId: 'student-id' }),
    }));
  });

  it('does not expose a card for a student outside the authorized branch scope', async () => {
    const { controller, findFirst } = controllerFor(null);

    await expect(controller.preview(auth, 'outside-branch-student')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ branchId: { in: ['branch-id'] } }),
    }));
  });

  it('returns private photo availability in bulk card generation without leaking storage keys', async () => {
    const { controller, findMany } = controllerFor(null, [
      {
        id: 's1',
        studentNo: 'SKH-2026-000001',
        fullNameEn: 'Student One',
        fullNameSi: null,
        preferredName: null,
        qrSecret: 'secret-1',
        photoKey: null,
        photo: { studentId: 's1' },
        branch: { id: 'branch-id', name: 'Main', nameSi: null },
        grade: { nameEn: 'Grade 10', nameSi: null },
      },
      {
        id: 's2',
        studentNo: 'SKH-2026-000002',
        fullNameEn: 'Student Two',
        fullNameSi: null,
        preferredName: null,
        qrSecret: 'secret-2',
        photoKey: null,
        photo: null,
        branch: { id: 'branch-id', name: 'Main', nameSi: null },
        grade: null,
      },
    ]);

    const result = await controller.cards(auth, { studentIds: ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'] });

    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ branchId: { in: ['branch-id'] } }),
    }));
    expect(result.data[0]).toMatchObject({ id: 's1', hasPhoto: true, photoUrl: '/api/v1/admin/id-cards/s1/photo', qr: 'C1.secret-1' });
    expect(result.data[0]).not.toHaveProperty('photoKey');
    expect(result.data[0]).not.toHaveProperty('qrSecret');
    expect(result.data[1]).toMatchObject({ id: 's2', hasPhoto: false, photoUrl: null, qr: 'C1.secret-2' });
  });

  it('serves database-backed student photos inline with private cache control', async () => {
    const data = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
    const { controller } = controllerFor({
      branchId: 'branch-id',
      photoKey: null,
      photo: { data, mimeType: 'image/jpeg' },
    });
    const set = vi.fn();
    const send = vi.fn();
    const res = { set, send } as unknown as Parameters<typeof controller.photo>[2];

    await controller.photo(auth, 'student-id', res);

    expect(set).toHaveBeenCalledWith(expect.objectContaining({
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, no-store',
    }));
    expect(send).toHaveBeenCalledWith(data);
  });
});
