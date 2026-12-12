import { mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { AuthContext, PrismaService } from '../src/common/core';
import type { AccessService } from '../src/common/access.service';
import { ClassPictureController } from '../src/modules/academics/class-picture.controller';

const auth: AuthContext = { userId: 'u', sessionId: 's', role: 'INSTITUTE_ADMIN', branchIds: ['b1'], permissions: ['classes.read', 'classes.manage'] };
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1]);
const upload = (bytes: Buffer) => { const file = path.join(mkdtempSync(path.join(tmpdir(), 'cp-')), 'random.jpg'); writeFileSync(file, bytes); return { path: file, mimetype: 'image/jpeg', size: bytes.length, originalname: 'x.jpg' } as never as { path: string; mimetype: string; size: number; originalname: string }; };

function setup(cls: Record<string, unknown>, allowed = true) {
  const db = {
    class: { findUnique: vi.fn().mockResolvedValue(cls), findUniqueOrThrow: vi.fn().mockResolvedValue(cls), update: vi.fn() },
    storedFile: { upsert: vi.fn(), deleteMany: vi.fn(), findUnique: vi.fn().mockResolvedValue({ data: JPEG, mimeType: 'image/jpeg' }) },
    auditLog: { create: vi.fn() },
  };
  const assertClass = allowed ? vi.fn().mockResolvedValue({ id: 'c', branchId: 'b1' }) : vi.fn().mockRejectedValue(new Error('BRANCH_SCOPE'));
  return { db, assertClass, ctl: new ClassPictureController(db as unknown as PrismaService, { assertClass } as unknown as AccessService) };
}
const res = () => ({ set: vi.fn(), send: vi.fn() });

describe('class card picture', () => {
  it('stores the new picture, drops the old one and records who did it', async () => {
    const { db, ctl } = setup({ imageKey: 'class-pictures/old.jpg' }); const file = upload(JPEG);
    const r = await ctl.upload(auth, 'c', file);
    expect(r.data.imageKey).toBe('class-pictures/random.jpg');
    expect(db.class.update).toHaveBeenCalledWith({ where: { id: 'c' }, data: { imageKey: 'class-pictures/random.jpg' } });
    expect(db.storedFile.deleteMany).toHaveBeenCalledWith({ where: { key: 'class-pictures/old.jpg' } });
    expect(db.auditLog.create).toHaveBeenCalledOnce();
    expect(existsSync(file.path)).toBe(false);
  });

  it('refuses a class of another branch and leaves nothing behind', async () => {
    const { db, ctl } = setup({ imageKey: null }, false); const file = upload(JPEG);
    await expect(ctl.upload(auth, 'c', file)).rejects.toThrow('BRANCH_SCOPE');
    expect(db.storedFile.upsert).not.toHaveBeenCalled();
    expect(existsSync(file.path)).toBe(false);
  });

  it('refuses a file that only claims to be a picture', async () => {
    const { db, ctl } = setup({ imageKey: null });
    await expect(ctl.upload(auth, 'c', upload(Buffer.from('<script>alert(1)</script>')))).rejects.toBeTruthy();
    expect(db.class.update).not.toHaveBeenCalled();
  });

  it('shows the public picture only while the website shows the class', async () => {
    for (const hidden of [{ isPublic: false, isActive: true }, { isPublic: true, isActive: false }]) {
      const { ctl } = setup({ imageKey: 'class-pictures/a.jpg', ...hidden });
      await expect(ctl.publicPicture('c', res() as never)).rejects.toBeTruthy();
    }
    const { ctl } = setup({ imageKey: 'class-pictures/a.jpg', isPublic: true, isActive: true }); const r = res();
    await ctl.publicPicture('c', r as never);
    expect(r.send).toHaveBeenCalledOnce();
  });

  it('checks object access before a staff preview', async () => {
    const { ctl } = setup({ imageKey: 'class-pictures/a.jpg', isPublic: false, isActive: true }, false);
    await expect(ctl.staffPicture(auth, 'c', res() as never)).rejects.toThrow('BRANCH_SCOPE');
  });
});
