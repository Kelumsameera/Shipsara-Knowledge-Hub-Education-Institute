import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { sendCriticalSoon } from '../../common/dispatch';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { randomInt } from 'node:crypto';
import type { Response } from 'express';
import { z } from 'zod';
import { normalizeLkPhone } from '@skh/validation';
import { Auth, AuthContext, Errors, PrismaService, ZodPipe, audit, emit, randomToken, sha256 } from '../../common/core';
import path from 'node:path';
import { Upload, acceptUpload, discard, privateUpload, sendPrivate, sendPrivateInlineBytes, mimeOf, STORAGE_ROOT } from '../../common/files';
import { existsSync, readFileSync } from 'node:fs';

/** photoKey is `<storage key>.<ext>`; the extension records the verified image type. */
const fileOf = (photoKey: string) => ({ path: path.join(STORAGE_ROOT, photoKey.replace(/\.\w+$/, '')) } as Upload);

const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const PHOTO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

const contactSchema = z.object({ kind: z.enum(['email', 'phone']), value: z.string().trim().min(3).max(120) });
type ContactBody = z.infer<typeof contactSchema>;

/** Normalise and validate a new email/phone; returns null when malformed. */
function normalise(kind: 'email' | 'phone', v: string) {
  if (kind === 'phone') return normalizeLkPhone(v);
  const e = v.toLowerCase();
  return z.string().email().safeParse(e).success ? e : null;
}

/**
 * Self-service profile. Contact changes are two-step: a one-time code goes ONLY to the new address, and the
 * account is changed after that code is confirmed. An address held by any other account is refused, so a user
 * can never attach to, or take over, someone else's account by typing their email or phone.
 */
@ApiTags('auth')
@Controller('auth/profile')
export class ProfileController {
  constructor(private db: PrismaService) {}

  @Get()
  async get(@Auth() a: AuthContext) {
    const u = await this.db.user.findUniqueOrThrow({ where: { id: a.userId }, select: { id: true, displayName: true, email: true, phone: true, emailVerifiedAt: true, phoneVerifiedAt: true, photoKey: true, locale: true, mfaEnabled: true } });
    const pending = await this.db.verificationToken.findMany({ where: { userId: a.userId, purpose: { in: ['EMAIL_VERIFY', 'PHONE_OTP'] }, usedAt: null, expiresAt: { gt: new Date() } }, select: { purpose: true, target: true, expiresAt: true } });
    const { photoKey, ...rest } = u;
    const stored = await this.db.userPhoto.findUnique({ where: { userId: a.userId }, select: { userId: true } });
    // A legacy disk photo counts only while its file still exists (Render's disk is wiped on deploy).
    const hasPhoto = !!stored || (!!photoKey && existsSync(path.join(STORAGE_ROOT, photoKey.replace(/\.\w+$/, ''))));
    return { data: { ...rest, hasPhoto, pending: pending.map((p) => ({ kind: p.purpose === 'EMAIL_VERIFY' ? 'email' : 'phone', target: p.target, expiresAt: p.expiresAt })) } };
  }

  @Patch()
  async update(@Auth() a: AuthContext, @Body(new ZodPipe(z.object({ displayName: z.string().trim().min(2).max(80) }))) b: { displayName: string }) {
    const u = await this.db.user.update({ where: { id: a.userId }, data: { displayName: b.displayName }, select: { id: true, displayName: true } });
    await audit(this.db, a, 'profile.updated', 'User', a.userId, { fields: ['displayName'] });
    return { data: u };
  }

  // ── Photo ──
  @Post('photo') @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', privateUpload('avatars', 2 * 1024 * 1024, PHOTO_TYPES)))
  async photo(@Auth() a: AuthContext, @UploadedFile() file?: Upload) {
    acceptUpload(file, 'avatars');
    const data = readFileSync(file!.path); discard(file);
    const old = await this.db.user.findUniqueOrThrow({ where: { id: a.userId }, select: { photoKey: true } });
    await this.db.$transaction([
      this.db.userPhoto.upsert({ where: { userId: a.userId }, create: { userId: a.userId, data, mimeType: file!.mimetype }, update: { data, mimeType: file!.mimetype } }),
      this.db.user.update({ where: { id: a.userId }, data: { photoKey: null } }),
    ]);
    if (old.photoKey) discard(fileOf(old.photoKey));
    await audit(this.db, a, 'profile.photo_changed', 'User', a.userId);
    return { data: { hasPhoto: true } };
  }

  @Delete('photo') @HttpCode(204)
  async removePhoto(@Auth() a: AuthContext) {
    const old = await this.db.user.findUniqueOrThrow({ where: { id: a.userId }, select: { photoKey: true } });
    const { count } = await this.db.userPhoto.deleteMany({ where: { userId: a.userId } });
    if (!old.photoKey && !count) return;
    if (old.photoKey) { await this.db.user.update({ where: { id: a.userId }, data: { photoKey: null } }); discard(fileOf(old.photoKey)); }
    await audit(this.db, a, 'profile.photo_removed', 'User', a.userId);
  }

  /** Own photo only; the key never leaves the server. */
  @Get('photo')
  async getPhoto(@Auth() a: AuthContext, @Res() res: Response) {
    const stored = await this.db.userPhoto.findUnique({ where: { userId: a.userId } });
    if (stored) return sendPrivateInlineBytes(res, stored.data, `photo.${stored.mimeType.split('/')[1]}`, stored.mimeType);
    const u = await this.db.user.findUniqueOrThrow({ where: { id: a.userId }, select: { photoKey: true } });
    if (!u.photoKey) throw Errors.notFound();
    const ext = u.photoKey.split('.').pop()!;
    sendPrivate(res, u.photoKey.replace(/\.\w+$/, ''), `photo.${ext}`, mimeOf(`x.${ext}`));
  }

  // ── Contact change ──
  @Post('contact') @HttpCode(202) @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async requestContact(@Auth() a: AuthContext, @Body(new ZodPipe(contactSchema)) b: ContactBody) {
    const value = normalise(b.kind, b.value);
    if (!value) throw Errors.badRequest('VALIDATION', [{ path: 'value', message: b.kind === 'phone' ? 'phone' : 'email' }]);
    const me = await this.db.user.findUniqueOrThrow({ where: { id: a.userId }, select: { email: true, phone: true } });
    if ((b.kind === 'email' ? me.email : me.phone) === value) throw Errors.badRequest('CONTACT_UNCHANGED');
    const clash = await this.db.user.findFirst({ where: { id: { not: a.userId }, ...(b.kind === 'email' ? { email: value } : { phone: value }) }, select: { id: true } });
    if (clash) throw Errors.conflict('CONTACT_IN_USE');
    const purpose = b.kind === 'email' ? 'EMAIL_VERIFY' as const : 'PHONE_OTP' as const;
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const salt = randomToken(16);
    await this.db.$transaction(async (tx) => {
      // Only the latest request is valid.
      await tx.verificationToken.updateMany({ where: { userId: a.userId, purpose, usedAt: null }, data: { usedAt: new Date() } });
      const t = await tx.verificationToken.create({ data: { userId: a.userId, purpose, tokenHash: sha256(salt + code), target: value, payload: { kind: b.kind, salt }, expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000) } });
      await emit(tx, 'auth.contact_verify', { userId: a.userId, tokenId: t.id, kind: b.kind, value, code });
      await audit(tx, a, 'profile.contact_change_requested', 'User', a.userId, { kind: b.kind });
    });
    sendCriticalSoon(this.db, a.userId);
    return { data: { kind: b.kind, target: value, expiresInMinutes: CODE_MINUTES } };
  }

  @Post('contact/confirm') @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async confirmContact(@Auth() a: AuthContext, @Body(new ZodPipe(z.object({ kind: z.enum(['email', 'phone']), code: z.string().regex(/^\d{6}$/) }))) b: { kind: 'email' | 'phone'; code: string }) {
    const purpose = b.kind === 'email' ? 'EMAIL_VERIFY' as const : 'PHONE_OTP' as const;
    const t = await this.db.verificationToken.findFirst({ where: { userId: a.userId, purpose, usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } });
    if (!t || !t.target || t.attempts >= MAX_ATTEMPTS) throw Errors.badRequest('CODE_INVALID');
    const salt = (t.payload as { salt?: string } | null)?.salt ?? '';
    if (sha256(salt + b.code) !== t.tokenHash) {
      await this.db.verificationToken.update({ where: { id: t.id }, data: { attempts: { increment: 1 }, ...(t.attempts + 1 >= MAX_ATTEMPTS ? { usedAt: new Date() } : {}) } });
      throw Errors.badRequest('CODE_INVALID');
    }
    const value = t.target;
    try {
      await this.db.$transaction(async (tx) => {
        await tx.verificationToken.update({ where: { id: t.id }, data: { usedAt: new Date() } });
        const clash = await tx.user.findFirst({ where: { id: { not: a.userId }, ...(b.kind === 'email' ? { email: value } : { phone: value }) }, select: { id: true } });
        if (clash) throw Errors.conflict('CONTACT_IN_USE');
        await tx.user.update({ where: { id: a.userId }, data: b.kind === 'email' ? { email: value, emailVerifiedAt: new Date() } : { phone: value, phoneVerifiedAt: new Date() } });
        // A parent's alerts go to the guardian record; keep it in step with the verified login contact.
        await tx.guardian.updateMany({ where: { userId: a.userId }, data: b.kind === 'email' ? { email: value } : { phone: value } });
        // Contact details are a recovery channel: sign out other devices.
        await tx.session.updateMany({ where: { userId: a.userId, revokedAt: null, NOT: { id: a.sessionId } }, data: { revokedAt: new Date() } });
        await audit(tx, a, 'profile.contact_changed', 'User', a.userId, { kind: b.kind });
      });
    } catch (e: any) {
      if (e?.code === 'P2002') throw Errors.conflict('CONTACT_IN_USE');
      throw e;
    }
    return { data: { kind: b.kind, value } };
  }
}
