import {
  ArgumentsHost, CanActivate, Catch, ExceptionFilter, ExecutionContext, HttpException, Injectable,
  OnModuleDestroy, OnModuleInit, PipeTransform, SetMetadata, createParamDecorator, Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PrismaClient, Prisma } from '@skh/database';
import type { Request, Response, NextFunction } from 'express';
import { z, ZodSchema } from 'zod';
import { randomUUID, createCipheriv, createDecipheriv, randomBytes, createHash, createHmac, timingSafeEqual } from 'crypto';
import { formatSequence } from '@skh/config';

// ── Errors ──────────────────────────────────────────────
export class AppError extends HttpException {
  constructor(status: number, public code: string, message?: string, public details?: unknown) {
    super({ code, message: message ?? code, details }, status);
  }
}
export const Errors = {
  badRequest: (code = 'BAD_REQUEST', d?: unknown) => new AppError(400, code, undefined, d),
  unauthorized: (code = 'UNAUTHORIZED') => new AppError(401, code),
  forbidden: (code = 'FORBIDDEN') => new AppError(403, code),
  notFound: (code = 'NOT_FOUND') => new AppError(404, code),
  conflict: (code = 'CONFLICT', d?: unknown) => new AppError(409, code, undefined, d),
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private log = new Logger('HTTP');
  catch(ex: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const req = host.switchToHttp().getRequest<Request & { requestId?: string }>();
    let status = 500;
    let body: { code: string; message: string; details?: unknown } = { code: 'INTERNAL', message: 'errors.generic' };
    if (ex instanceof HttpException) {
      status = ex.getStatus();
      const r = ex.getResponse();
      body = typeof r === 'object' && r && 'code' in r ? (r as typeof body) : { code: `HTTP_${status}`, message: ex.message };
    } else if (ex instanceof Prisma.PrismaClientKnownRequestError && ex.code === 'P2002') {
      status = 409; body = { code: 'DUPLICATE', message: 'errors.duplicate' };
    } else {
      this.log.error((ex as Error)?.stack ?? String(ex)); // never echo internals to clients
    }
    res.status(status).json({ error: body, requestId: req.requestId });
  }
}

// ── Request id ──────────────────────────────────────────
export function requestIdMiddleware(req: Request & { requestId?: string }, res: Response, next: NextFunction) {
  const incoming = req.header('x-request-id');
  req.requestId = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
  res.setHeader('x-request-id', req.requestId);
  next();
}

// ── Prisma ──────────────────────────────────────────────
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    await this.$connect();
    // The public registration flow requires the institute's real branch to exist.
    // Keep this idempotent and limited to the official MAIN branch; demo data is
    // never created by application startup.
    await this.branch.upsert({
      where: { code: 'MAIN' },
      update: {
        name: 'Mahiyanganaya Main Branch',
        nameSi: 'මහියංගනය ප්‍රධාන ශාඛාව',
        address: '275, Kudalunuka, Yawela, Mahiyanganaya, Sri Lanka',
        phone: '+94775031015',
        isActive: true,
      },
      create: {
        code: 'MAIN',
        name: 'Mahiyanganaya Main Branch',
        nameSi: 'මහියංගනය ප්‍රධාන ශාඛාව',
        address: '275, Kudalunuka, Yawela, Mahiyanganaya, Sri Lanka',
        phone: '+94775031015',
        isActive: true,
      },
    });
  }
  async onModuleDestroy() { await this.$disconnect(); }
}
export type Tx = Prisma.TransactionClient;

// ── Validation ──────────────────────────────────────────
export class ZodPipe implements PipeTransform {
  constructor(private schema: ZodSchema) {}
  transform(value: unknown) {
    const r = this.schema.safeParse(value);
    if (!r.success) throw Errors.badRequest('VALIDATION', r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
    return r.data;
  }
}

/**
 * The PATCH version of a create schema: every field optional and no defaults. Plain `.partial()` still fills in
 * defaults for missing fields, so editing one field would silently reset the others (an online class became physical).
 */
export function patchOf<T extends z.ZodObject>(schema: T): ReturnType<T['partial']> {
  const bare = Object.fromEntries(Object.entries(schema.shape).map(([k, v]) => [k, v instanceof z.ZodDefault ? v.removeDefault() : v]));
  return schema.extend(bare as z.ZodRawShape).partial() as ReturnType<T['partial']>;
}

// ── Auth context ────────────────────────────────────────
export interface AuthContext {
  userId: string;
  sessionId: string;
  role: string;
  branchIds: string[] | null; // null = all branches
  permissions: string[];
  studentId?: string;
  guardianId?: string;
  teacherId?: string;
  requestId?: string;
  ip?: string;
}

export const IS_PUBLIC = 'isPublic';
export const PERMS = 'permissions';
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Requires ALL listed permissions. */
export const RequirePermissions = (...p: string[]) => SetMetadata(PERMS, p);
export const Auth = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthContext => {
  return ctx.switchToHttp().getRequest().auth;
});

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private reflector: Reflector, private jwt: JwtService) {}
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    const req = ctx.switchToHttp().getRequest<Request & { auth?: AuthContext; requestId?: string }>();
    const header = req.header('authorization');
    const token = header?.startsWith('Bearer ') ? header.slice(7) : req.cookies?.skh_access;
    if (token) {
      try {
        const p = await this.jwt.verifyAsync<AuthContext & { sub: string; sid: string }>(token);
        req.auth = { ...p, userId: p.sub, sessionId: p.sid, requestId: req.requestId, ip: req.ip };
      } catch {
        if (!isPublic) throw Errors.unauthorized('TOKEN_INVALID');
      }
    }
    // Optional working-branch view chosen in the UI. It can only NARROW the token's scope, never widen it.
    const want = req.header('x-branch');
    if (req.auth && want && want !== 'all') {
      if (!/^[0-9a-f-]{36}$/i.test(want) || (req.auth.branchIds !== null && !req.auth.branchIds.includes(want))) throw Errors.forbidden('BRANCH_SCOPE');
      req.auth.branchIds = [want];
    }
    if (isPublic) return true;
    if (!req.auth) throw Errors.unauthorized();
    const needed = this.reflector.getAllAndOverride<string[]>(PERMS, [ctx.getHandler(), ctx.getClass()]) ?? [];
    if (!needed.every((p) => req.auth!.permissions.includes(p))) throw Errors.forbidden();
    return true;
  }
}

/** Throw unless the actor may see data in this branch. */
export function assertBranch(auth: AuthContext, branchId: string) {
  if (auth.branchIds !== null && !auth.branchIds.includes(branchId)) throw Errors.forbidden('BRANCH_SCOPE');
}
export function branchFilter(auth: AuthContext) {
  return auth.branchIds === null ? {} : { branchId: { in: auth.branchIds } };
}
/** Branch scope plus an optional requested branch. A requested branch can only narrow the caller's scope, never widen it. */
export function narrowBranch(auth: AuthContext, requested?: string | null): { branchId?: string | { in: string[] } } {
  if (!requested) return branchFilter(auth);
  return auth.branchIds === null || auth.branchIds.includes(requested) ? { branchId: requested } : { branchId: { in: [] } };
}

// ── Crypto helpers ──────────────────────────────────────
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export function hmac(secret: string, data: string) { return createHmac('sha256', secret).update(data).digest('base64url'); }
export function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a), bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function encKey() {
  const k = process.env.APP_ENCRYPTION_KEY;
  if (!k || Buffer.from(k, 'base64').length !== 32) throw new Error('APP_ENCRYPTION_KEY must be 32 bytes base64');
  return Buffer.from(k, 'base64');
}
export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', encKey(), iv);
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}
export function decrypt(blob: string): string {
  const [iv, tag, data] = blob.split('.').map((s) => Buffer.from(s, 'base64'));
  const d = createDecipheriv('aes-256-gcm', encKey(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
}

// ── Sequences (gap-free per key, transactional) ─────────
export async function nextSequence(tx: Tx, key: string): Promise<number> {
  const row = await tx.documentSequence.upsert({
    where: { key }, create: { key, value: 1 }, update: { value: { increment: 1 } },
  });
  return row.value;
}
export async function nextDocumentNumber(tx: Tx, kind: 'STUDENT' | 'INVOICE' | 'RECEIPT' | 'CERT', format: string, now = new Date()) {
  const year = Number(new Intl.DateTimeFormat('en', { timeZone: 'Asia/Colombo', year: 'numeric' }).format(now));
  return formatSequence(format, year, await nextSequence(tx, `${kind}:${year}`));
}

// ── Audit & outbox ──────────────────────────────────────
const REDACT = /password|token|secret|card|otp/i;
export function redact(o: unknown): unknown {
  if (Array.isArray(o)) return o.map(redact);
  if (o && typeof o === 'object') return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, REDACT.test(k) ? '[REDACTED]' : redact(v)]));
  return o;
}
export async function audit(tx: Tx | PrismaClient, auth: Partial<AuthContext> | null, action: string, resource: string, resourceId?: string, changes?: unknown, branchId?: string) {
  await tx.auditLog.create({
    data: {
      actorId: auth?.userId, action, resource, resourceId, branchId, requestId: auth?.requestId, ip: auth?.ip,
      changes: changes === undefined ? undefined : (redact(changes) as Prisma.InputJsonValue),
    },
  });
}
/** Transactional outbox: written in the same transaction as the business change; the worker delivers. */
export async function emit(tx: Tx, type: string, payload: Record<string, unknown>, dedupeKey?: string) {
  await tx.outboxEvent.create({ data: { type, payload: payload as Prisma.InputJsonValue, dedupeKey } });
}
