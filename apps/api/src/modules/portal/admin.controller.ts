import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { sendCriticalSoon } from '../../common/dispatch';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import type { Prisma } from '@skh/database';
import { paginationSchema, orderFrom, lkPhone, password as passwordRule } from '@skh/validation';
import { hashPassword } from '../auth/auth.service';
import { PERMISSIONS } from '@skh/config';
import { AccessService } from '../../common/access.service';
import { Auth, AuthContext, PrismaService, Tx, ZodPipe, Errors, RequirePermissions, audit, emit, randomToken, sha256, branchFilter } from '../../common/core';

const STAFF_ROLES = ['INSTITUTE_ADMIN', 'BRANCH_MANAGER', 'ACADEMIC_COORDINATOR', 'ACCOUNTANT', 'RECEPTIONIST', 'ATTENDANCE_OFFICER', 'ASSISTANT_TEACHER'];
const userQuery = paginationSchema.extend({ role: z.string().max(40).optional(), status: z.enum(['INVITED', 'ACTIVE', 'SUSPENDED', 'DISABLED']).optional() });
const inviteSchema = z.object({
  displayName: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().optional(),
  phone: z.string().trim().regex(/^\+94\d{9}$/).optional(),
  roleKey: z.string().max(60), branchId: z.string().uuid().nullable().optional(), position: z.string().max(80).optional(),
}).strict().refine((v) => v.email || v.phone, { message: 'CONTACT_REQUIRED' });
const profileSchema = z.object({
  displayName: z.string().trim().min(2).max(120).optional(),
  username: z.string().trim().toUpperCase().regex(/^[A-Z0-9._-]{3,40}$/, 'validation.username').nullable().optional(),
  email: z.string().trim().toLowerCase().email().nullable().optional(),
  phone: z.string().trim().regex(/^\+94\d{9}$/).nullable().optional(),
  locale: z.enum(['si', 'en']).optional(),
}).strict();
const setPasswordSchema = z.object({ password: passwordRule, revokeSessions: z.boolean().default(true) }).strict();
const roleSchema = z.object({ name: z.string().trim().min(2).max(60), description: z.string().max(300).optional(), permissions: z.array(z.enum(PERMISSIONS)).max(PERMISSIONS.length) }).strict();
const guardianCreateSchema = z.object({
  studentId: z.string().uuid(), relation: z.enum(['MOTHER', 'FATHER', 'GUARDIAN', 'OTHER']),
  fullName: z.string().trim().min(2).max(120), phone: lkPhone,
  email: z.string().trim().toLowerCase().email().max(200).optional(),
  nic: z.string().trim().regex(/^([0-9]{9}[VvXx]|[0-9]{12})$/, 'validation.nic').optional(),
  address: z.string().trim().max(300).optional(),
  invite: z.boolean().default(false),
}).strict();
const auditQuery = paginationSchema.extend({ action: z.string().max(80).optional(), resource: z.string().max(60).optional(), actorId: z.string().uuid().optional(), from: z.coerce.date().optional(), to: z.coerce.date().optional() });

/**
 * Users, roles, audit log and guardians administration.
 * Privilege rules: nobody can grant a role carrying a permission they do not hold themselves,
 * only SUPER_ADMIN can grant SUPER_ADMIN, branch-scoped actors can only assign their own branches,
 * and actors cannot suspend or re-role themselves.
 */
@ApiTags('admin')
@Controller('admin')
export class AccessAdminController {
  constructor(private db: PrismaService, private access: AccessService) {}

  private async assertCanGrant(a: AuthContext, roleId: string, branchId: string | null | undefined) {
    const role = await this.db.role.findUnique({ where: { id: roleId }, include: { permissions: { include: { permission: true } } } });
    if (!role) throw Errors.notFound();
    if (['STUDENT', 'PARENT', 'TEACHER'].includes(role.key)) throw Errors.badRequest('ROLE_NOT_ASSIGNABLE');
    if (role.key === 'SUPER_ADMIN' && a.role !== 'SUPER_ADMIN') throw Errors.forbidden('PRIVILEGE_ESCALATION');
    if (role.permissions.some((p) => !a.permissions.includes(p.permission.key))) throw Errors.forbidden('PRIVILEGE_ESCALATION');
    if (a.branchIds !== null && (!branchId || !a.branchIds.includes(branchId))) throw Errors.forbidden('BRANCH_SCOPE');
    return role;
  }
  private userScope(a: AuthContext): Prisma.UserWhereInput {
    return a.branchIds === null ? {} : { roles: { some: { branchId: { in: a.branchIds } } } };
  }

  @Get('users') @RequirePermissions('users.read')
  async users(@Auth() a: AuthContext, @Query(new ZodPipe(userQuery)) q: z.infer<typeof userQuery>) {
    const where: Prisma.UserWhereInput = {
      deletedAt: null, ...this.userScope(a),
      roles: { some: { role: { key: q.role ? q.role : { notIn: ['STUDENT', 'PARENT'] } }, ...(a.branchIds === null ? {} : { branchId: { in: a.branchIds } }) } },
      ...(q.status ? { status: q.status } : {}),
      ...(q.q ? { OR: [{ displayName: { contains: q.q, mode: 'insensitive' } }, { email: { contains: q.q.toLowerCase() } }, { phone: { contains: q.q } }, { username: { contains: q.q.toUpperCase() } }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.user.findMany({
        where, skip: (q.page - 1) * q.pageSize, take: q.pageSize, orderBy: orderFrom(q.sort, { name: 'displayName', status: 'status', lastLogin: 'lastLoginAt', created: 'createdAt' }, { createdAt: 'desc' }),
        select: { id: true, displayName: true, username: true, email: true, phone: true, locale: true, status: true, lockedUntil: true, lastLoginAt: true, createdAt: true, mfaEnabled: true, teacher: { select: { _count: { select: { classTeachers: { where: { class: { isActive: true } } } } } } }, roles: { select: { id: true, branchId: true, role: { select: { id: true, key: true, name: true } }, branch: { select: { name: true } } } } },
      }),
      this.db.user.count({ where }),
    ]);
    return { data: rows, meta: { page: q.page, pageSize: q.pageSize, total } };
  }

  @Post('users') @RequirePermissions('users.manage')
  async invite(@Auth() a: AuthContext, @Body(new ZodPipe(inviteSchema)) b: z.infer<typeof inviteSchema>) {
    const roleRow = await this.db.role.findUnique({ where: { key: b.roleKey } });
    if (!roleRow) throw Errors.badRequest('ROLE_UNKNOWN');
    await this.assertCanGrant(a, roleRow.id, b.branchId ?? null);
    // Never attach to (or take over) an existing account by contact details.
    const clash = await this.db.user.findFirst({ where: { OR: [b.email ? { email: b.email } : {}, b.phone ? { phone: b.phone } : {}].filter((x) => Object.keys(x).length) } });
    if (clash) throw Errors.conflict('CONTACT_IN_USE');
    const token = randomToken();
    const invited = await this.db.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { displayName: b.displayName, email: b.email ?? null, phone: b.phone ?? null, status: 'INVITED', locale: 'si', roles: { create: { roleId: roleRow.id, branchId: b.branchId ?? null } } }, select: { id: true, displayName: true, status: true } });
      await tx.staff.create({ data: { userId: user.id, fullName: b.displayName, position: b.position, branchId: b.branchId ?? null } });
      await tx.verificationToken.create({ data: { userId: user.id, purpose: 'INVITATION', tokenHash: sha256(token), target: b.phone ?? b.email, expiresAt: new Date(Date.now() + 7 * 86_400_000) } });
      await emit(tx, 'user.invited', { userId: user.id, token });
      await audit(tx, a, 'user.invited', 'User', user.id, { roleKey: b.roleKey, branchId: b.branchId, email: b.email, phone: b.phone }, b.branchId ?? undefined);
      return user;
    });
    sendCriticalSoon(this.db, invited.id);
    return { data: invited };
  }

  /** Loads a user the actor may administer: in scope, not themselves, not more privileged. */
  private async manageable(a: AuthContext, id: string) {
    if (id === a.userId) throw Errors.badRequest('CANNOT_CHANGE_SELF');
    const u = await this.db.user.findFirst({ where: { id, deletedAt: null, ...this.userScope(a) }, include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } } });
    if (!u) throw Errors.notFound();
    if (u.roles.some((r) => (r.role.key === 'SUPER_ADMIN' && a.role !== 'SUPER_ADMIN') || r.role.permissions.some((p) => !a.permissions.includes(p.permission.key)))) throw Errors.forbidden('PRIVILEGE_ESCALATION');
    return u;
  }

  @Get('users/:id') @RequirePermissions('users.read')
  async user(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const u = await this.db.user.findFirst({ where: { id, deletedAt: null, ...this.userScope(a) }, select: { id: true, displayName: true, username: true, email: true, phone: true, locale: true, status: true, mfaEnabled: true, lockedUntil: true, lastLoginAt: true, createdAt: true, roles: { select: { role: { select: { key: true, name: true } }, branch: { select: { name: true } } } } } });
    if (!u) throw Errors.notFound();
    return { data: u };
  }

  @Patch('users/:id') @RequirePermissions('users.manage')
  async updateProfile(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(profileSchema)) b: z.infer<typeof profileSchema>) {
    const u = await this.manageable(a, id);
    const data: Prisma.UserUpdateInput = {};
    const changed: Record<string, { before: unknown; after: unknown }> = {};
    for (const k of ['displayName', 'username', 'email', 'phone', 'locale'] as const) {
      if (b[k] === undefined || b[k] === u[k]) continue;
      (data as any)[k] = b[k]; changed[k] = { before: u[k], after: b[k] };
    }
    if (!Object.keys(changed).length) return { data: { ok: true } };
    if (b.email === null && b.phone === null && !(b.username ?? u.username)) throw Errors.badRequest('CONTACT_REQUIRED');
    const unique = [changed.username && b.username ? { username: b.username } : null, changed.email && b.email ? { email: b.email } : null, changed.phone && b.phone ? { phone: b.phone } : null].filter(Boolean) as Prisma.UserWhereInput[];
    if (unique.length && await this.db.user.findFirst({ where: { id: { not: id }, OR: unique } })) throw Errors.conflict('IDENTIFIER_IN_USE');
    if (changed.email) data.emailVerifiedAt = null;
    if (changed.phone) data.phoneVerifiedAt = null;
    const loginChanged = !!(changed.username || changed.email || changed.phone);
    await this.db.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data });
      if (changed.displayName) await tx.staff.updateMany({ where: { userId: id }, data: { fullName: b.displayName! } });
      if (loginChanged) await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await audit(tx, a, 'user.profile.changed', 'User', id, changed);
    });
    return { data: { ok: true, sessionsRevoked: loginChanged } };
  }

  /** Sets a password. For someone still invited this also activates the account and cancels the invitation link. */
  @Post('users/:id/password') @HttpCode(204) @RequirePermissions('users.manage')
  async setPassword(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(setPasswordSchema)) b: z.infer<typeof setPasswordSchema>) {
    const u = await this.manageable(a, id);
    const activate = u.status === 'INVITED';
    const passwordHash = await hashPassword(b.password);
    await this.db.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { passwordHash, failedLogins: 0, lockedUntil: null, ...(activate ? { status: 'ACTIVE' } : {}) } });
      if (activate) await tx.verificationToken.updateMany({ where: { userId: id, purpose: 'INVITATION', usedAt: null }, data: { usedAt: new Date() } });
      if (b.revokeSessions) await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await emit(tx, 'auth.password_changed', { userId: id, via: 'admin', nonce: randomToken(12) });
      await audit(tx, a, 'user.password.set', 'User', id, { revokeSessions: b.revokeSessions, activated: activate });
    });
  }

  @Post('users/:id/unlock') @HttpCode(204) @RequirePermissions('users.manage')
  async unlock(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.manageable(a, id);
    await this.db.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { failedLogins: 0, lockedUntil: null } });
      await audit(tx, a, 'user.unlocked', 'User', id, {});
    });
  }

  /** For someone who lost their authenticator: turns two-step verification off and signs them out everywhere. */
  @Post('users/:id/mfa/reset') @HttpCode(204) @RequirePermissions('users.manage')
  async resetMfa(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const u = await this.manageable(a, id);
    if (!u.mfaEnabled) throw Errors.conflict('MFA_NOT_ON');
    await this.db.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { mfaEnabled: false, mfaSecret: null } });
      await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await audit(tx, a, 'user.mfa.reset', 'User', id, {});
    });
  }

  /** Sends a fresh invitation; earlier links stop working. */
  @Post('users/:id/invite') @HttpCode(204) @RequirePermissions('users.manage')
  async resendInvite(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const u = await this.manageable(a, id);
    if (u.status !== 'INVITED') throw Errors.conflict('ALREADY_ACTIVE');
    if (!u.email && !u.phone) throw Errors.badRequest('CONTACT_REQUIRED');
    const token = randomToken();
    await this.db.$transaction(async (tx) => {
      await tx.verificationToken.updateMany({ where: { userId: id, purpose: 'INVITATION', usedAt: null }, data: { usedAt: new Date() } });
      await tx.verificationToken.create({ data: { userId: id, purpose: 'INVITATION', tokenHash: sha256(token), target: u.phone ?? u.email, expiresAt: new Date(Date.now() + 7 * 86_400_000) } });
      await emit(tx, 'user.invited', { userId: id, token });
      await audit(tx, a, 'auth.reinvited', 'User', id);
    });
    sendCriticalSoon(this.db, id);
  }

  /** Closes every way into an account and releases its username, email and phone. The row stays for history. */
  private async closeLogin(tx: Tx, id: string) {
    const now = new Date();
    await tx.user.update({ where: { id }, data: { status: 'DISABLED', deletedAt: now, email: null, phone: null, username: null, passwordHash: null, mfaSecret: null, mfaEnabled: false, emailVerifiedAt: null, phoneVerifiedAt: null } });
    await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now } });
    await tx.verificationToken.updateMany({ where: { userId: id, usedAt: null }, data: { usedAt: now } });
    await tx.device.updateMany({ where: { userId: id }, data: { pushToken: null } });
    await tx.userRole.deleteMany({ where: { userId: id } });
  }

  /**
   * Removes a login. The row is kept (soft delete) because attendance, payments, documents and the audit log refer to it,
   * but every way in is closed and the username, email and phone are released so they can be invited again.
   * A teacher's profile and class assignments stay; only the public listing is switched off.
   */
  @Delete('users/:id') @HttpCode(204) @RequirePermissions('users.manage')
  async removeUser(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const u = await this.manageable(a, id);
    const linked = await this.db.user.findUnique({ where: { id }, select: { student: { select: { id: true } }, guardian: { select: { id: true } } } });
    // Student and parent logins are managed with their own records.
    if (linked?.student || linked?.guardian) throw Errors.conflict('USER_LINKED');
    await this.db.$transaction(async (tx) => {
      await this.closeLogin(tx, id);
      await tx.teacher.updateMany({ where: { userId: id }, data: { isPublic: false } });
      await audit(tx, a, 'user.removed', 'User', id, { displayName: u.displayName, username: u.username, email: u.email, phone: u.phone, status: u.status, roles: u.roles.map((r) => ({ role: r.role.key, branchId: r.branchId })) });
    });
  }

  @Post('users/:id/status') @HttpCode(204) @RequirePermissions('users.manage')
  async setStatus(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']), reason: z.string().max(300).optional() }).strict())) b: { status: 'ACTIVE' | 'SUSPENDED'; reason?: string }) {
    if (id === a.userId) throw Errors.badRequest('CANNOT_CHANGE_SELF');
    const u = await this.db.user.findFirst({ where: { id, deletedAt: null, ...this.userScope(a) }, include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } } });
    if (!u) throw Errors.notFound();
    // Cannot suspend someone more privileged than yourself.
    if (u.roles.some((r) => r.role.key === 'SUPER_ADMIN' || r.role.permissions.some((p) => !a.permissions.includes(p.permission.key)))) throw Errors.forbidden('PRIVILEGE_ESCALATION');
    if (u.status === 'INVITED' && b.status === 'ACTIVE') throw Errors.badRequest('NOT_ACCEPTED');
    await this.db.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { status: b.status } });
      if (b.status === 'SUSPENDED') await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await audit(tx, a, b.status === 'SUSPENDED' ? 'user.suspended' : 'user.reactivated', 'User', id, { reason: b.reason });
    });
  }

  @Put('users/:id/roles') @RequirePermissions('users.manage')
  async setRoles(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ roles: z.array(z.object({ roleId: z.string().uuid(), branchId: z.string().uuid().nullable() })).min(1).max(10) }).strict())) b: { roles: { roleId: string; branchId: string | null }[] }) {
    if (id === a.userId) throw Errors.badRequest('CANNOT_CHANGE_SELF');
    const u = await this.db.user.findFirst({ where: { id, deletedAt: null, ...this.userScope(a) }, include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } } });
    if (!u) throw Errors.notFound();
    // Existing assignments the actor could not grant are preserved untouched; the actor may only change grantable ones.
    const locked = u.roles.filter((r) => ['STUDENT', 'PARENT', 'TEACHER'].includes(r.role.key) || r.role.key === 'SUPER_ADMIN' && a.role !== 'SUPER_ADMIN' || r.role.permissions.some((p) => !a.permissions.includes(p.permission.key)) || (a.branchIds !== null && (!r.branchId || !a.branchIds.includes(r.branchId))));
    for (const r of b.roles) await this.assertCanGrant(a, r.roleId, r.branchId);
    await this.db.$transaction(async (tx) => {
      await tx.userRole.deleteMany({ where: { userId: id, id: { notIn: locked.map((r) => r.id) } } });
      for (const r of b.roles) {
        if (locked.some((l) => l.roleId === r.roleId && l.branchId === r.branchId)) continue;
        await tx.userRole.create({ data: { userId: id, roleId: r.roleId, branchId: r.branchId } });
      }
      // Force a fresh token so the new permissions apply immediately.
      await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await audit(tx, a, 'user.roles.changed', 'User', id, { before: u.roles.map((r) => ({ role: r.role.key, branchId: r.branchId })), after: b.roles });
    });
    return { data: { ok: true } };
  }

  @Get('roles') @RequirePermissions('users.read')
  async roles() {
    const roles = await this.db.role.findMany({ orderBy: [{ isSystem: 'desc' }, { name: 'asc' }], include: { permissions: { include: { permission: { select: { key: true } } } }, _count: { select: { users: true } } } });
    return { data: roles.map((r) => ({ id: r.id, key: r.key, name: r.name, description: r.description, isSystem: r.isSystem, users: r._count.users, permissions: r.permissions.map((p) => p.permission.key), assignable: !['STUDENT', 'PARENT', 'TEACHER'].includes(r.key) })), meta: { catalogue: PERMISSIONS, staffRoles: STAFF_ROLES } };
  }

  @Post('roles') @RequirePermissions('roles.manage')
  async createRole(@Auth() a: AuthContext, @Body(new ZodPipe(roleSchema)) b: z.infer<typeof roleSchema>) {
    if (b.permissions.some((p: string) => !a.permissions.includes(p))) throw Errors.forbidden('PRIVILEGE_ESCALATION');
    return { data: await this.db.$transaction(async (tx) => {
      const perms = await tx.permission.findMany({ where: { key: { in: b.permissions } } });
      const role = await tx.role.create({ data: { key: `custom_${randomToken(6).toLowerCase().replace(/[^a-z0-9]/g, '')}`, name: b.name, description: b.description, isSystem: false, permissions: { create: perms.map((p) => ({ permissionId: p.id })) } } });
      await audit(tx, a, 'role.created', 'Role', role.id, b);
      return role;
    }) };
  }

  @Put('roles/:id') @RequirePermissions('roles.manage')
  async updateRole(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(roleSchema)) b: z.infer<typeof roleSchema>) {
    const role = await this.db.role.findUnique({ where: { id }, include: { permissions: { include: { permission: true } } } });
    if (!role) throw Errors.notFound();
    if (role.isSystem) throw Errors.badRequest('SYSTEM_ROLE_LOCKED');
    const before: string[] = role.permissions.map((p) => p.permission.key);
    // Both adding and removing a permission requires holding it.
    const changed = [...b.permissions.filter((p) => !before.includes(p)), ...before.filter((p) => !(b.permissions as string[]).includes(p))];
    if (changed.some((p) => !a.permissions.includes(p))) throw Errors.forbidden('PRIVILEGE_ESCALATION');
    await this.db.$transaction(async (tx) => {
      const perms = await tx.permission.findMany({ where: { key: { in: b.permissions } } });
      await tx.rolePermission.deleteMany({ where: { roleId: id } });
      await tx.rolePermission.createMany({ data: perms.map((p) => ({ roleId: id, permissionId: p.id })) });
      await tx.role.update({ where: { id }, data: { name: b.name, description: b.description } });
      await tx.session.updateMany({ where: { revokedAt: null, user: { roles: { some: { roleId: id } } } }, data: { revokedAt: new Date() } });
      await audit(tx, a, 'role.updated', 'Role', id, { before, after: b.permissions });
    });
    return { data: { ok: true } };
  }

  @Delete('roles/:id') @HttpCode(204) @RequirePermissions('roles.manage')
  async deleteRole(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const role = await this.db.role.findUnique({ where: { id }, include: { _count: { select: { users: true } } } });
    if (!role) throw Errors.notFound();
    if (role.isSystem) throw Errors.badRequest('SYSTEM_ROLE_LOCKED');
    if (role._count.users) throw Errors.conflict('ROLE_IN_USE');
    await this.db.$transaction(async (tx) => { await tx.role.delete({ where: { id } }); await audit(tx, a, 'role.deleted', 'Role', id, { name: role.name }); });
  }

  @Get('audit') @RequirePermissions('audit.read')
  async audit(@Auth() a: AuthContext, @Query(new ZodPipe(auditQuery)) q: z.infer<typeof auditQuery>) {
    const where: Prisma.AuditLogWhereInput = {
      ...(a.branchIds === null ? {} : { branchId: { in: a.branchIds } }),
      ...(q.action ? { action: { startsWith: q.action } } : {}), ...(q.resource ? { resource: q.resource } : {}), ...(q.actorId ? { actorId: q.actorId } : {}),
      ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
      ...(q.q ? { OR: [{ action: { contains: q.q } }, { resourceId: q.q }, { actor: { displayName: { contains: q.q, mode: 'insensitive' } } }] } : {}),
    };
    const [rows, total, resources] = await Promise.all([
      this.db.auditLog.findMany({ where, skip: (q.page - 1) * q.pageSize, take: q.pageSize, orderBy: { createdAt: q.sort === 'created' ? 'asc' : 'desc' }, include: { actor: { select: { displayName: true } } } }),
      this.db.auditLog.count({ where }),
      this.db.auditLog.findMany({ distinct: ['resource'], select: { resource: true }, orderBy: { resource: 'asc' } }),
    ]);
    return { data: rows, meta: { page: q.page, pageSize: q.pageSize, total, resources: resources.map((r) => r.resource) } };
  }

  /** One parent/guardian with all linked children in the caller's branch scope. */
  @Get('guardians/:id') @RequirePermissions('guardians.read')
  async guardian(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const g = await this.db.guardian.findFirst({
      where: { id, ...(a.branchIds === null ? {} : { students: { some: { student: branchFilter(a) } } }) },
      select: { id: true, fullName: true, phone: true, email: true, nic: true, address: true, userId: true, user: { select: { status: true } },
        students: { where: { student: branchFilter(a) }, select: { id: true, relation: true, isPrimary: true, verifiedAt: true, student: { select: { id: true, studentNo: true, fullNameEn: true, fullNameSi: true } } } } },
    });
    if (!g) throw Errors.notFound();
    return { data: g };
  }

  /**
   * Edit a parent's details. Branch-scoped admins may edit only parents of children in their branches.
   * If the parent has a portal account, its name, phone and email change with it (refused if another
   * account already uses that phone or email, so nobody can take over someone else's login).
   */
  @Patch('guardians/:id') @RequirePermissions('guardians.manage')
  async updateGuardian(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(z.object({
      fullName: z.string().trim().min(2).max(120).optional(),
      phone: lkPhone.optional(),
      email: z.string().trim().toLowerCase().email().max(200).nullable().optional().or(z.literal('').transform(() => null)),
      nic: z.string().trim().regex(/^([0-9]{9}[VvXx]|[0-9]{12})$/, 'validation.nic').nullable().optional().or(z.literal('').transform(() => null)),
      address: z.string().trim().max(300).nullable().optional().or(z.literal('').transform(() => null)),
      relation: z.object({ linkId: z.string().uuid(), value: z.enum(['MOTHER', 'FATHER', 'GUARDIAN', 'OTHER']) }).optional(),
    }).strict())) b: { fullName?: string; phone?: string; email?: string | null; nic?: string | null; address?: string | null; relation?: { linkId: string; value: 'MOTHER' | 'FATHER' | 'GUARDIAN' | 'OTHER' } }) {
    const before = await this.db.guardian.findFirst({
      where: { id, ...(a.branchIds === null ? {} : { students: { some: { student: branchFilter(a) } } }) },
      include: { students: { select: { id: true, studentId: true, relation: true, student: { select: { branchId: true } } } }, user: { select: { phone: true, email: true, roles: { select: { role: { select: { key: true } } } } } } },
    });
    if (!before) throw Errors.notFound();
    // A parent who also works here signs in with the same phone and email. Changing those here would hand their
    // staff login to whoever controls the new address, so staff contacts change only under Users (users.manage).
    const staffLogin = !!before.user?.roles.some((r) => !['PARENT', 'STUDENT'].includes(r.role.key));
    if (staffLogin && ((b.phone && b.phone !== before.user!.phone) || (b.email !== undefined && b.email !== before.user!.email))) throw Errors.conflict('GUARDIAN_IS_STAFF');
    const { relation, ...fields } = b;
    const { user: _login, ...beforeRow } = before;
    if (relation && !before.students.some((s) => s.id === relation.linkId && (a.branchIds === null || a.branchIds.includes(s.student.branchId)))) throw Errors.notFound();
    if (before.userId && (fields.phone || fields.email)) {
      const clash = await this.db.user.findFirst({ where: { id: { not: before.userId }, OR: [...(fields.phone ? [{ phone: fields.phone }] : []), ...(fields.email ? [{ email: fields.email }] : [])] }, select: { id: true } });
      if (clash) throw Errors.conflict('CONTACT_IN_USE');
    }
    const after = await this.db.$transaction(async (tx) => {
      const g = await tx.guardian.update({ where: { id }, data: fields });
      if (before.userId) {
        const u: Prisma.UserUpdateInput = {};
        if (fields.fullName) u.displayName = fields.fullName;
        if (fields.phone) u.phone = fields.phone;
        if (fields.email !== undefined) u.email = fields.email;
        if (Object.keys(u).length) await tx.user.update({ where: { id: before.userId }, data: u });
      }
      if (relation) await tx.studentGuardian.update({ where: { id: relation.linkId }, data: { relation: relation.value } });
      return g;
    });
    const changed = Object.fromEntries(Object.keys(fields).filter((k) => (beforeRow as Record<string, unknown>)[k] !== (after as Record<string, unknown>)[k]).map((k) => [k, { from: (beforeRow as Record<string, unknown>)[k], to: (after as Record<string, unknown>)[k] }]));
    await audit(this.db, a, 'guardian.updated', 'Guardian', id, { ...changed, ...(relation ? { relation: relation.value } : {}), accountSynced: !!before.userId });
    return { data: after };
  }

  /**
   * Adds a parent to a registered student. Staff vouch for the link, so it is verified at once (needs guardians.verify).
   * A parent already on file with the same phone is linked as they are; their saved details are not overwritten.
   */
  @Post('guardians') @RequirePermissions('guardians.manage', 'guardians.verify')
  async addGuardian(@Auth() a: AuthContext, @Body(new ZodPipe(guardianCreateSchema)) b: z.infer<typeof guardianCreateSchema>) {
    const { branchId } = await this.access.assertStudent(a, b.studentId, 'manage');
    const student = await this.db.student.findUniqueOrThrow({ where: { id: b.studentId }, select: { status: true } });
    if (student.status !== 'ACTIVE') throw Errors.conflict('STUDENT_NOT_ACTIVE');
    const existing = await this.db.guardian.findFirst({ where: { phone: b.phone }, include: { students: { select: { studentId: true } }, user: { select: { status: true } } } });
    if (existing?.students.some((s) => s.studentId === b.studentId)) throw Errors.conflict('GUARDIAN_LINKED');
    const token = randomToken();
    const r = await this.db.$transaction(async (tx) => {
      const g = existing ?? await tx.guardian.create({ data: { fullName: b.fullName, phone: b.phone, email: b.email ?? null, nic: b.nic ?? null, address: b.address ?? null } });
      const hasPrimary = await tx.studentGuardian.count({ where: { studentId: b.studentId, isPrimary: true } });
      await tx.studentGuardian.create({ data: { studentId: b.studentId, guardianId: g.id, relation: b.relation, isPrimary: !hasPrimary, verifiedAt: new Date(), verifiedById: a.userId } });
      let userId: string | null = null;
      if (b.invite && !g.userId) {
        // Never take over another person's account: the phone or email must be free.
        const clash = await tx.user.findFirst({ where: { OR: [{ phone: g.phone }, ...(g.email ? [{ email: g.email }] : [])] }, select: { id: true } });
        if (clash) throw Errors.conflict('CONTACT_IN_USE');
        const role = await tx.role.findUniqueOrThrow({ where: { key: 'PARENT' } });
        userId = (await tx.user.create({ data: { displayName: g.fullName, phone: g.phone, email: g.email, status: 'INVITED', roles: { create: { roleId: role.id } } } })).id;
        await tx.guardian.update({ where: { id: g.id }, data: { userId } });
      } else if (b.invite && existing?.user?.status === 'INVITED') userId = g.userId;
      if (userId) {
        await tx.verificationToken.updateMany({ where: { userId, purpose: 'INVITATION', usedAt: null }, data: { usedAt: new Date() } });
        await tx.verificationToken.create({ data: { userId, purpose: 'INVITATION', tokenHash: sha256(token), target: g.phone, expiresAt: new Date(Date.now() + 7 * 86_400_000) } });
        await emit(tx, 'user.invited', { userId, token });
      }
      await audit(tx, a, 'guardian.added', 'Guardian', g.id, { studentId: b.studentId, relation: b.relation, existing: !!existing, invited: !!userId }, branchId);
      return { id: g.id, fullName: g.fullName, existing: !!existing, invitedUserId: userId };
    });
    if (r.invitedUserId) sendCriticalSoon(this.db, r.invitedUserId);
    return { data: { id: r.id, fullName: r.fullName, existing: r.existing, invited: !!r.invitedUserId } };
  }

  /**
   * Removes a parent: their details, their links to children and their portal access. Students are never touched.
   * Branch-scoped admins may remove only parents whose children are all in their branches.
   */
  @Delete('guardians/:id') @HttpCode(204) @RequirePermissions('guardians.manage', 'guardians.verify')
  async removeGuardian(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const g = await this.db.guardian.findFirst({
      where: { id, ...(a.branchIds === null ? {} : { students: { some: { student: branchFilter(a) } } }) },
      include: { students: { select: { studentId: true, relation: true, isPrimary: true, student: { select: { branchId: true } } } }, user: { select: { student: { select: { id: true } }, teacher: { select: { id: true } }, staff: { select: { id: true } }, roles: { select: { id: true, role: { select: { key: true } } } } } } },
    });
    if (!g) throw Errors.notFound();
    if (g.userId === a.userId) throw Errors.badRequest('CANNOT_CHANGE_SELF');
    if (a.branchIds !== null && g.students.some((s) => !a.branchIds!.includes(s.student.branchId))) throw Errors.forbidden('BRANCH_SCOPE');
    await this.db.$transaction(async (tx) => {
      await tx.guardian.delete({ where: { id } });
      // Keep one primary contact for each child when another parent remains.
      for (const s of g.students.filter((x) => x.isPrimary)) {
        const next = await tx.studentGuardian.findFirst({ where: { studentId: s.studentId, verifiedAt: { not: null } }, select: { id: true } });
        if (next) await tx.studentGuardian.update({ where: { id: next.id }, data: { isPrimary: true } });
      }
      if (g.userId && g.user) {
        const otherUse = g.user.student || g.user.teacher || g.user.staff || g.user.roles.some((r) => r.role.key !== 'PARENT');
        if (otherUse) {
          // The same person is also staff, a teacher or a student: only their parent access ends.
          await tx.userRole.deleteMany({ where: { userId: g.userId, role: { key: 'PARENT' } } });
          await tx.session.updateMany({ where: { userId: g.userId, revokedAt: null }, data: { revokedAt: new Date() } });
        } else await this.closeLogin(tx, g.userId);
      }
      await audit(tx, a, 'guardian.removed', 'Guardian', id, { fullName: g.fullName, phone: g.phone, email: g.email, students: g.students.map((s) => ({ studentId: s.studentId, relation: s.relation })), hadAccount: !!g.userId }, g.students[0]?.student.branchId);
    });
  }

  @Get('guardians') @RequirePermissions('guardians.read')
  async guardians(@Auth() a: AuthContext, @Query(new ZodPipe(paginationSchema)) q: z.infer<typeof paginationSchema>) {
    const where: Prisma.GuardianWhereInput = {
      ...(a.branchIds === null ? {} : { students: { some: { student: branchFilter(a) } } }),
      ...(q.q ? { OR: [{ fullName: { contains: q.q, mode: 'insensitive' } }, { phone: { contains: q.q } }, { email: { contains: q.q.toLowerCase() } }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.guardian.findMany({
        where, skip: (q.page - 1) * q.pageSize, take: q.pageSize, orderBy: orderFrom(q.sort, { name: 'fullName', created: 'createdAt' }, { createdAt: 'desc' }),
        select: { id: true, fullName: true, phone: true, email: true, createdAt: true, user: { select: { status: true, lastLoginAt: true } },
          students: { where: { student: branchFilter(a) }, select: { relation: true, isPrimary: true, verifiedAt: true, student: { select: { id: true, studentNo: true, fullNameEn: true, fullNameSi: true } } } } },
      }),
      this.db.guardian.count({ where }),
    ]);
    return { data: rows, meta: { page: q.page, pageSize: q.pageSize, total } };
  }
}
