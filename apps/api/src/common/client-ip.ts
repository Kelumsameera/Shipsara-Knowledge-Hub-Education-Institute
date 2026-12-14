import { ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { InjectThrottlerOptions, InjectThrottlerStorage, ThrottlerGuard, type ThrottlerModuleOptions, type ThrottlerStorage } from '@nestjs/throttler';
import type { NextFunction, Request, Response } from 'express';
import { CLIENT_IP_HEADER, verifyClientIp } from '@skh/config/dist/clientIp';
import { IS_PUBLIC, PrismaService } from './core';
import { getIntegration } from './integrations';

const REFRESH_MS = 60_000;

/** Replaces `req.ip` (a shared proxy) with the visitor address the website vouches for. Unsigned requests are left as they are. */
export function clientIpMiddleware(db: PrismaService) {
  let secret: string | undefined, loadedAt = 0, loading: Promise<void> | null = null;
  const load = async () => {
    try { secret = process.env.EMAIL_RELAY_SECRET || (await getIntegration<{ secret?: string }>(db, 'EMAIL_RELAY')).secrets.secret; }
    catch { /* keep the previous value; the proxy address is the fallback */ }
    loadedAt = Date.now(); loading = null;
  };
  return async (req: Request, _res: Response, next: NextFunction) => {
    const header = req.header(CLIENT_IP_HEADER);
    if (header) {
      if (Date.now() - loadedAt > REFRESH_MS) await (loading ??= load());
      const ip = verifyClientIp(secret, header);
      if (ip) Object.defineProperty(req, 'ip', { value: ip, configurable: true });
    }
    next();
  };
}

/**
 * Counts signed-in requests per session, so a classroom or office sharing one connection does not share one limit.
 * Public endpoints (login, registration, password reset, contact form) always count per address.
 */
@Injectable()
export class VisitorThrottlerGuard extends ThrottlerGuard {
  constructor(@InjectThrottlerOptions() options: ThrottlerModuleOptions, @InjectThrottlerStorage() storage: ThrottlerStorage, reflector: Reflector, private jwt: JwtService) {
    super(options, storage, reflector);
  }
  protected async getTracker(req: Record<string, any>, ctx?: ExecutionContext): Promise<string> {
    const isPublic = ctx && this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    const header = (req as Request).header('authorization');
    const token = header?.startsWith('Bearer ') ? header.slice(7) : req.cookies?.skh_access;
    if (!isPublic && token) {
      try { return `session:${this.jwt.verify<{ sid: string }>(token).sid}`; } catch { /* expired or forged: count by address */ }
    }
    return super.getTracker(req);
  }
}
