import { getSetting } from '../../common/settings';
import { sendCriticalSoon } from '../../common/dispatch';
import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { ROLE_PERMISSIONS, PRIVILEGED_ROLES, SystemRole } from '@skh/config';
import { normalizeLkPhone } from '@skh/validation';
import { PrismaService, Errors, sha256, randomToken, audit, emit, encrypt, decrypt, AuthContext } from '../../common/core';
import { newTotpSecret, verifyTotp } from './totp';

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
const REFRESH_DAYS = 30;
export const ACCESS_TTL_SECONDS = 15 * 60;

export const hashPassword = (p: string) => argon2.hash(p, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2 });

@Injectable()
export class AuthService {
  constructor(private db: PrismaService, private jwt: JwtService) {}

  private async findByIdentifier(identifier: string) {
    const id = identifier.trim();
    if (id.includes('@')) return this.db.user.findUnique({ where: { email: id.toLowerCase() } });
    const phone = normalizeLkPhone(id);
    if (phone) {
      const u = await this.db.user.findUnique({ where: { phone } });
      if (u) return u;
    }
    return this.db.user.findUnique({ where: { username: id.toUpperCase() } });
  }

  async login(identifier: string, password: string, mfaCode: string | undefined, meta: { ip?: string; userAgent?: string; deviceId?: string }) {
    const user = await this.findByIdentifier(identifier);
    // Uniform failure to avoid account enumeration; still spend hashing time.
    if (!user || !user.passwordHash || user.deletedAt) {
      await argon2.hash('dummy-password-to-equalise-timing');
      throw Errors.unauthorized('auth.invalid');
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) throw Errors.unauthorized('auth.locked');
    const ok = await argon2.verify(user.passwordHash, password);
    if (!ok) {
      await this.countFailure(user, meta.ip);
      throw Errors.unauthorized('auth.invalid');
    }
    if (user.status === 'SUSPENDED' || user.status === 'DISABLED') throw Errors.forbidden('auth.suspended');

    if (user.mfaEnabled) {
      if (!mfaCode) throw Errors.unauthorized('MFA_REQUIRED');
      if (!verifyTotp(decrypt(user.mfaSecret!), mfaCode)) {
        // A 6-digit code is guessable without a limit, so wrong codes lock the account like wrong passwords.
        await this.countFailure(user, meta.ip);
        throw Errors.unauthorized('MFA_INVALID');
      }
    }

    await this.db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
    const tokens = await this.createSession(user.id, meta);
    await audit(this.db, { userId: user.id, ip: meta.ip }, 'auth.login', 'User', user.id);
    return tokens;
  }

  private async countFailure(user: { id: string; failedLogins: number }, ip?: string) {
    const failed = user.failedLogins + 1;
    await this.db.user.update({
      where: { id: user.id },
      data: { failedLogins: failed >= MAX_FAILED ? 0 : failed, lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null },
    });
    await audit(this.db, { userId: user.id, ip }, 'auth.login_failed', 'User', user.id);
  }

  async createSession(userId: string, meta: { ip?: string; userAgent?: string; deviceId?: string }, roleKey?: string) {
    const refresh = randomToken(48);
    const session = await this.db.session.create({
      data: {
        userId, refreshTokenHash: sha256(refresh), ip: meta.ip, userAgent: meta.userAgent?.slice(0, 300),
        deviceId: meta.deviceId, expiresAt: new Date(Date.now() + REFRESH_DAYS * 86_400_000),
      },
    });
    const ctx = await this.buildContext(userId, session.id, roleKey);
    return { accessToken: await this.sign(ctx), refreshToken: refresh, context: ctx };
  }

  /** Resolve the active role, its permissions and branch scope. */
  async buildContext(userId: string, sessionId: string, roleKey?: string): Promise<AuthContext> {
    const user = await this.db.user.findUniqueOrThrow({
      where: { id: userId },
      include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } }, student: true, guardian: true, teacher: true },
    });
    if (!user.roles.length) throw Errors.forbidden('NO_ROLE');
    const keys = [...new Set(user.roles.map((r) => r.role.key))];
    const active = roleKey && keys.includes(roleKey) ? roleKey : (user.roles.find((r) => r.role.key === 'SUPER_ADMIN') ?? user.roles[0]).role.key;
    const assignments = user.roles.filter((r) => r.role.key === active);
    const perms = new Set<string>(assignments.flatMap((a) => a.role.permissions.map((p) => p.permission.key)));
    // Built-in roles also get their default catalogue (DB grants can extend it).
    (ROLE_PERMISSIONS[active as SystemRole] ?? []).forEach((p) => perms.add(p));
    const branchIds = assignments.some((a) => a.branchId === null) ? null : assignments.map((a) => a.branchId!);
    return {
      userId, sessionId, role: active, branchIds, permissions: [...perms],
      studentId: user.student?.id, guardianId: user.guardian?.id, teacherId: user.teacher?.id,
    };
  }

  private sign(ctx: AuthContext) {
    const { userId, sessionId, requestId, ip, ...rest } = ctx;
    return this.jwt.signAsync({ ...rest, sub: userId, sid: sessionId }, { expiresIn: ACCESS_TTL_SECONDS });
  }

  /**
   * Rotates the refresh token. A token of a revoked session that comes back revokes every session of the user.
   * A token already rotated inside a live session is refused, but that alone revokes nothing: two browser tabs
   * refreshing together do it legitimately.
   */
  async refresh(refreshToken: string, roleKey?: string) {
    const hash = sha256(refreshToken);
    const s = await this.db.session.findUnique({ where: { refreshTokenHash: hash }, include: { user: true } });
    if (!s) {
      throw Errors.unauthorized('SESSION_INVALID');
    }
    if (s.revokedAt) {
      await this.db.session.updateMany({ where: { userId: s.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      throw Errors.unauthorized('SESSION_REUSED');
    }
    if (s.expiresAt < new Date() || s.user.status !== 'ACTIVE') throw Errors.unauthorized('SESSION_EXPIRED');
    const next = randomToken(48);
    await this.db.session.update({ where: { id: s.id }, data: { refreshTokenHash: sha256(next), lastUsedAt: new Date(), activeRoleId: roleKey ?? s.activeRoleId } });
    const ctx = await this.buildContext(s.userId, s.id, roleKey ?? s.activeRoleId ?? undefined);
    return { accessToken: await this.sign(ctx), refreshToken: next, context: ctx };
  }

  async logout(sessionId: string) {
    await this.db.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async logoutAll(auth: AuthContext) {
    await this.db.session.updateMany({ where: { userId: auth.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(this.db, auth, 'auth.logout_all', 'User', auth.userId);
  }

  listSessions(userId: string) {
    return this.db.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, userAgent: true, ip: true, createdAt: true, lastUsedAt: true },
      orderBy: { lastUsedAt: 'desc' },
    });
  }

  async revokeSession(auth: AuthContext, id: string) {
    const r = await this.db.session.updateMany({ where: { id, userId: auth.userId }, data: { revokedAt: new Date() } });
    if (!r.count) throw Errors.notFound();
  }

  async me(auth: AuthContext) {
    const u = await this.db.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: { id: true, displayName: true, email: true, phone: true, locale: true, mfaEnabled: true, roles: { select: { branchId: true, role: { select: { key: true, name: true } } } } },
    });
    const mfaRequired = PRIVILEGED_ROLES.includes(auth.role as SystemRole) && (await getSetting(this.db, 'settings.security')).requireAdminMfa && !u.mfaEnabled;
    // Branches this user may switch between (from the signed token, not the narrowed request view).
    const tokenScope = u.roles.filter((r) => r.role.key === auth.role).map((r) => r.branchId);
    const branches = await this.db.branch.findMany({ where: tokenScope.includes(null) ? {} : { id: { in: tokenScope as string[] } }, select: { id: true, name: true, nameSi: true }, orderBy: { name: 'asc' } });
    return { ...u, branches, branchWide: tokenScope.includes(null), activeRole: auth.role, permissions: auth.permissions, studentId: auth.studentId, guardianId: auth.guardianId, teacherId: auth.teacherId, mfaRequired };
  }

  async setLocale(auth: AuthContext, locale: 'si' | 'en') {
    await this.db.user.update({ where: { id: auth.userId }, data: { locale } });
  }

  // ── Password reset ──
  async requestPasswordReset(identifier: string) {
    const user = await this.findByIdentifier(identifier);
    if (!user || user.status !== 'ACTIVE') return; // silent
    const token = randomToken(32);
    await this.db.$transaction(async (tx) => {
      await tx.verificationToken.create({
        data: { userId: user.id, purpose: 'PASSWORD_RESET', tokenHash: sha256(token), target: user.email ?? user.phone, expiresAt: new Date(Date.now() + 30 * 60_000) },
      });
      await emit(tx, 'auth.password_reset_requested', { userId: user.id, token });
    });
    sendCriticalSoon(this.db, user.id);
  }

  async resetPassword(token: string, newPassword: string) {
    const t = await this.db.verificationToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (!t || t.purpose !== 'PASSWORD_RESET' || t.usedAt || t.expiresAt < new Date() || !t.userId) throw Errors.badRequest('TOKEN_INVALID');
    const hash = await hashPassword(newPassword);
    await this.db.$transaction(async (tx) => {
      await tx.verificationToken.update({ where: { id: t.id }, data: { usedAt: new Date() } });
      await tx.user.update({ where: { id: t.userId! }, data: { passwordHash: hash, failedLogins: 0, lockedUntil: null } });
      await tx.session.updateMany({ where: { userId: t.userId!, revokedAt: null }, data: { revokedAt: new Date() } });
      await audit(tx, { userId: t.userId! }, 'auth.password_reset', 'User', t.userId!);
      await emit(tx, 'auth.password_changed', { userId: t.userId!, via: 'reset', nonce: t.id }, `pwchanged:${t.id}`);
    });
    sendCriticalSoon(this.db, t.userId!);
  }

  async changePassword(auth: AuthContext, current: string, next: string) {
    const u = await this.db.user.findUniqueOrThrow({ where: { id: auth.userId } });
    if (!u.passwordHash || !(await argon2.verify(u.passwordHash, current))) throw Errors.badRequest('auth.invalid');
    await this.db.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(next) } });
    await this.db.session.updateMany({ where: { userId: u.id, revokedAt: null, NOT: { id: auth.sessionId } }, data: { revokedAt: new Date() } });
    await audit(this.db, auth, 'auth.password_changed', 'User', u.id);
    await emit(this.db, 'auth.password_changed', { userId: u.id, via: 'change', nonce: randomToken(12) });
    sendCriticalSoon(this.db, u.id);
  }

  // ── MFA ──
  /** Password first, and never over an active setup: an unlocked browser must not be enough to replace or remove it. */
  async mfaSetup(auth: AuthContext, password: string) {
    const u = await this.confirmPassword(auth, password);
    if (u.mfaEnabled) throw Errors.conflict('MFA_ALREADY_ON');
    const secret = newTotpSecret();
    await this.db.user.update({ where: { id: u.id }, data: { mfaSecret: encrypt(secret) } });
    const label = encodeURIComponent(`Sipsara:${u.email ?? u.username ?? u.phone ?? u.displayName}`);
    return { secret, otpauth: `otpauth://totp/${label}?secret=${secret}&issuer=Sipsara` };
  }
  async mfaDisable(auth: AuthContext, password: string, code: string) {
    const u = await this.confirmPassword(auth, password);
    if (!u.mfaEnabled || !u.mfaSecret) throw Errors.conflict('MFA_NOT_ON');
    if (!verifyTotp(decrypt(u.mfaSecret), code)) throw Errors.badRequest('MFA_INVALID');
    await this.db.user.update({ where: { id: u.id }, data: { mfaEnabled: false, mfaSecret: null } });
    await audit(this.db, auth, 'auth.mfa_disabled', 'User', u.id);
  }
  private async confirmPassword(auth: AuthContext, password: string) {
    const u = await this.db.user.findUniqueOrThrow({ where: { id: auth.userId } });
    if (!u.passwordHash || !(await argon2.verify(u.passwordHash, password))) throw Errors.badRequest('auth.invalid');
    return u;
  }
  async mfaEnable(auth: AuthContext, code: string) {
    const u = await this.db.user.findUniqueOrThrow({ where: { id: auth.userId } });
    if (!u.mfaSecret || !verifyTotp(decrypt(u.mfaSecret), code)) throw Errors.badRequest('MFA_INVALID');
    await this.db.user.update({ where: { id: u.id }, data: { mfaEnabled: true } });
    await this.db.session.updateMany({ where: { userId: u.id, revokedAt: null, NOT: { id: auth.sessionId } }, data: { revokedAt: new Date() } });
    await audit(this.db, auth, 'auth.mfa_enabled', 'User', u.id);
  }

  // ── Invitations ──
  private async validInvitation(token: string) {
    const t = await this.db.verificationToken.findUnique({ where: { tokenHash: sha256(token) }, include: { user: { select: { id: true, displayName: true, status: true, username: true, phone: true, email: true } } } });
    if (!t || t.purpose !== 'INVITATION' || t.usedAt || t.expiresAt < new Date() || !t.user) throw Errors.badRequest('INVITATION_INVALID');
    if (t.user.status === 'SUSPENDED' || t.user.status === 'DISABLED') throw Errors.forbidden('auth.suspended');
    return t;
  }

  async inspectInvitation(token: string) {
    const t = await this.validInvitation(token);
    // Tell the user what they will log in with; never reveal anything else.
    return { displayName: t.user!.displayName, loginId: t.user!.username ?? t.user!.email ?? t.user!.phone, expiresAt: t.expiresAt };
  }

  async acceptInvitation(token: string, newPassword: string, meta: { ip?: string; userAgent?: string }) {
    const t = await this.validInvitation(token);
    const hash = await hashPassword(newPassword);
    await this.db.$transaction(async (tx) => {
      const used = await tx.verificationToken.updateMany({ where: { id: t.id, usedAt: null }, data: { usedAt: new Date() } });
      if (!used.count) throw Errors.badRequest('INVITATION_INVALID'); // raced a parallel accept
      // Revoke every other outstanding invitation for this user.
      await tx.verificationToken.updateMany({ where: { userId: t.userId!, purpose: 'INVITATION', usedAt: null }, data: { usedAt: new Date() } });
      await tx.user.update({
        where: { id: t.userId! },
        data: { passwordHash: hash, status: 'ACTIVE', ...(t.target && t.target === t.user!.phone ? { phoneVerifiedAt: new Date() } : {}) },
      });
      await audit(tx, { userId: t.userId!, ip: meta.ip }, 'auth.invitation_accepted', 'User', t.userId!);
    });
    return this.createSession(t.userId!, meta);
  }

  /** Staff re-sends an invitation; older unused links stop working. */
  async reinvite(auth: AuthContext, userId: string) {
    const user = await this.db.user.findUnique({ where: { id: userId } });
    if (!user) throw Errors.notFound();
    if (user.status !== 'INVITED') throw Errors.conflict('ALREADY_ACTIVE');
    const token = randomToken();
    await this.db.$transaction(async (tx) => {
      await tx.verificationToken.updateMany({ where: { userId, purpose: 'INVITATION', usedAt: null }, data: { usedAt: new Date() } });
      await tx.verificationToken.create({ data: { userId, purpose: 'INVITATION', tokenHash: sha256(token), target: user.phone ?? user.email, expiresAt: new Date(Date.now() + 7 * 86_400_000) } });
      await emit(tx, 'user.invited', { userId, token });
      await audit(tx, auth, 'auth.reinvited', 'User', userId);
    });
    sendCriticalSoon(this.db, userId);
  }
}
