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

function controllerFor(student: unknown) {
  const findFirst = vi.fn().mockResolvedValue(student);
  const auditCreate = vi.fn().mockResolvedValue({});
  const db = {
    student: { findFirst },
    auditLog: { create: auditCreate },
  } as unknown as PrismaService;
  return { controller: new IdCardsController(db), findFirst, auditCreate };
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
    });

    const result = await controller.preview(auth, 'student-id');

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
});
