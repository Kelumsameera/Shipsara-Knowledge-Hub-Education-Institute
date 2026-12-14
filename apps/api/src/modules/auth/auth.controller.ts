import { isDeployed } from '../../env';
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { loginSchema, password } from '@skh/validation';
import { Auth, AuthContext, Public, ZodPipe, Errors, RequirePermissions } from '../../common/core';
import { AuthService, ACCESS_TTL_SECONDS } from './auth.service';

const secure = () => isDeployed();
function setCookies(res: Response, access: string, refresh: string) {
  const base = { httpOnly: true, secure: secure(), sameSite: 'lax' as const, path: '/' };
  res.cookie('skh_access', access, { ...base, maxAge: ACCESS_TTL_SECONDS * 1000 });
  res.cookie('skh_refresh', refresh, { ...base, path: '/api/v1/auth', maxAge: 30 * 86_400_000 });
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  /** Browser clients get HttpOnly cookies; mobile clients (x-client: mobile) get tokens in the body for secure storage. */
  @Public() // Per address. A class signing in together shares one address, and each account still locks after five wrong tries.
  @Post('login') @HttpCode(200) @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async login(@Body(new ZodPipe(loginSchema.extend({ deviceId: z.string().uuid().optional() }))) b: z.infer<typeof loginSchema> & { deviceId?: string },
    @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.auth.login(b.identifier, b.password, b.mfaCode, { ip: req.ip, userAgent: req.header('user-agent'), deviceId: b.deviceId });
    return this.respond(req, res, r);
  }

  @Public() @Post('refresh') @HttpCode(200) @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async refresh(@Body(new ZodPipe(z.object({ refreshToken: z.string().optional(), role: z.string().optional() }))) b: { refreshToken?: string; role?: string },
    @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = b.refreshToken ?? req.cookies?.skh_refresh;
    if (!token) throw Errors.unauthorized('SESSION_INVALID');
    return this.respond(req, res, await this.auth.refresh(token, b.role));
  }

  /** Switch workspace to another role the user holds. */
  @Post('switch-role') @HttpCode(200)
  async switchRole(@Body(new ZodPipe(z.object({ role: z.string(), refreshToken: z.string().optional() }))) b: { role: string; refreshToken?: string },
    @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = b.refreshToken ?? req.cookies?.skh_refresh;
    if (!token) throw Errors.unauthorized('SESSION_INVALID');
    const r = await this.auth.refresh(token, b.role);
    if (r.context.role !== b.role) throw Errors.forbidden('ROLE_NOT_ASSIGNED');
    return this.respond(req, res, r);
  }

  private respond(req: Request, res: Response, r: { accessToken: string; refreshToken: string; context: AuthContext }) {
    const { userId, role, permissions, branchIds, studentId, guardianId, teacherId } = r.context;
    const user = { userId, role, permissions, branchIds, studentId, guardianId, teacherId };
    if (req.header('x-client') === 'mobile') return { data: { ...r, context: user } };
    setCookies(res, r.accessToken, r.refreshToken);
    return { data: { context: user } };
  }

  @Post('logout') @HttpCode(204)
  async logout(@Auth() a: AuthContext, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(a.sessionId);
    res.clearCookie('skh_access', { path: '/' }); res.clearCookie('skh_refresh', { path: '/api/v1/auth' });
  }

  @Post('logout-all') @HttpCode(204)
  logoutAll(@Auth() a: AuthContext) { return this.auth.logoutAll(a); }

  @Get('me') async me(@Auth() a: AuthContext) { return { data: await this.auth.me(a) }; }

  @Get('sessions') async sessions(@Auth() a: AuthContext) { return { data: await this.auth.listSessions(a.userId) }; }

  @Delete('sessions/:id') @HttpCode(204)
  revoke(@Auth() a: AuthContext, @Param('id') id: string) { return this.auth.revokeSession(a, id); }

  @Post('locale') @HttpCode(204)
  locale(@Auth() a: AuthContext, @Body(new ZodPipe(z.object({ locale: z.enum(['si', 'en']) }))) b: { locale: 'si' | 'en' }) { return this.auth.setLocale(a, b.locale); }

  @Public() @Post('password/forgot') @HttpCode(202) @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async forgot(@Body(new ZodPipe(z.object({ identifier: z.string().min(3).max(120) }))) b: { identifier: string }) {
    await this.auth.requestPasswordReset(b.identifier);
    return { data: { accepted: true } };
  }

  @Public() @Post('password/reset') @HttpCode(204) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  reset(@Body(new ZodPipe(z.object({ token: z.string().min(20), password }))) b: { token: string; password: string }) {
    return this.auth.resetPassword(b.token, b.password);
  }

  @Post('password/change') @HttpCode(204)
  change(@Auth() a: AuthContext, @Body(new ZodPipe(z.object({ current: z.string(), password }))) b: { current: string; password: string }) {
    return this.auth.changePassword(a, b.current, b.password);
  }

  @Post('mfa/setup') @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async mfaSetup(@Auth() a: AuthContext, @Body(new ZodPipe(z.object({ password: z.string().min(1).max(200) }))) b: { password: string }) { return { data: await this.auth.mfaSetup(a, b.password) }; }
  @Post('mfa/disable') @HttpCode(204) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  mfaDisable(@Auth() a: AuthContext, @Body(new ZodPipe(z.object({ password: z.string().min(1).max(200), code: z.string().regex(/^\d{6}$/) }))) b: { password: string; code: string }) { return this.auth.mfaDisable(a, b.password, b.code); }
  @Post('mfa/enable') @HttpCode(204) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  mfaEnable(@Auth() a: AuthContext, @Body(new ZodPipe(z.object({ code: z.string().regex(/^\d{6}$/) }))) b: { code: string }) { return this.auth.mfaEnable(a, b.code); }

  @Public() @Get('invitation/:token') @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async invitation(@Param('token') token: string) { return { data: await this.auth.inspectInvitation(token) }; }

  @Public() @Post('invitation/accept') @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async accept(@Body(new ZodPipe(z.object({ token: z.string().min(20).max(200), password }))) b: { token: string; password: string },
    @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.respond(req, res, await this.auth.acceptInvitation(b.token, b.password, { ip: req.ip, userAgent: req.header('user-agent') }));
  }

  @Post('users/:id/reinvite') @HttpCode(204) @RequirePermissions('students.manage')
  reinvite(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) { return this.auth.reinvite(a, id); }
}
