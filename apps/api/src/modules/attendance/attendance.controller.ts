import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { scanSchema, ScanInput, manualAttendanceSchema, ManualAttendanceInput, paginationSchema } from '@skh/validation';
import { Auth, AuthContext, RequirePermissions, ZodPipe } from '../../common/core';
import { AttendanceService } from './attendance.service';

const batch = z.object({ events: z.array(z.any()).min(1).max(200) });

@ApiTags('attendance')
@Controller('attendance')
export class AttendanceController {
  constructor(private svc: AttendanceService) {}

  @Get('my-qr')
  async myQr(@Auth() a: AuthContext) { return { data: await this.svc.issueDigitalQr(a) }; }

  @Get('sessions/active') @RequirePermissions('attendance.scan')
  async active(@Auth() a: AuthContext) { return { data: await this.svc.activeSessions(a) }; }

  @Post('sessions/:id/open') @HttpCode(204) @RequirePermissions('attendance.scan')
  open(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) { return this.svc.openSession(a, id, true); }

  @Post('sessions/:id/close') @HttpCode(204) @RequirePermissions('attendance.scan')
  close(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) { return this.svc.openSession(a, id, false); }

  @Get('sessions/:id/roster') @RequirePermissions('attendance.read')
  async roster(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) { return this.svc.sessionRoster(a, id); }

  /** Class roster: enrolled students of a class (with a session's records when exactly one session exists). */
  @Get('classes/:id/roster') @RequirePermissions('attendance.read')
  async classRoster(
    @Auth() a: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodPipe(z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }))) q: { date?: string },
  ) {
    return { data: await this.svc.classRoster(a, id, q.date) };
  }

  /** Marking a class on a day without a timetabled session: returns that day's session, creating it when there is none. */
  @Post('classes/:id/session') @HttpCode(200) @RequirePermissions('attendance.scan')
  async classSession(
    @Auth() a: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    }))) b: { date: string; startTime: string; endTime: string },
  ) {
    return { data: await this.svc.sessionForMarking(a, id, b) };
  }

  @Get('manual/sessions') @RequirePermissions('attendance.read')
  async manualSessions(
    @Auth() a: AuthContext,
    @Query(new ZodPipe(z.object({
      sessionId: z.string().uuid().optional(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      branchId: z.string().uuid().optional(),
      classId: z.string().uuid().optional(),
    }))) q: { sessionId?: string; date?: string; branchId?: string; classId?: string },
  ) {
    return { data: await this.svc.manualContext(a, q) };
  }

  @Post('sessions/:id/manual') @HttpCode(200) @RequirePermissions('attendance.read')
  async manualMark(
    @Auth() a: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(manualAttendanceSchema)) b: ManualAttendanceInput,
  ) {
    return { data: await this.svc.manualMark(a, id, b) };
  }

  /** Photo of an enrolled student for the scanner/manual-attendance confirmation card. */
  @Get('sessions/:id/students/:studentId/photo') @RequirePermissions('attendance.read')
  photo(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Param('studentId', ParseUUIDPipe) studentId: string, @Res() res: Response) {
    return this.svc.scanPhoto(a, id, studentId, res);
  }

  @Post('scan') @HttpCode(200) @RequirePermissions('attendance.scan')
  async scan(@Auth() a: AuthContext, @Body(new ZodPipe(scanSchema)) b: ScanInput) { return { data: await this.svc.scan(a, b) }; }

  /** Offline queue upload. Each event is processed independently; results are returned per idempotency key. */
  @Post('sync') @HttpCode(200) @RequirePermissions('attendance.scan')
  async sync(@Auth() a: AuthContext, @Body(new ZodPipe(batch)) b: { events: unknown[] }) {
    const results = [];
    for (const raw of b.events) {
      const parsed = scanSchema.safeParse({ ...(raw as object), offline: true });
      if (!parsed.success) { results.push({ idempotencyKey: (raw as { idempotencyKey?: string })?.idempotencyKey, ok: false, error: 'VALIDATION' }); continue; }
      try {
        results.push({ idempotencyKey: parsed.data.idempotencyKey, ok: true, result: await this.svc.scan(a, parsed.data) });
      } catch (e) {
        const code = (e as { code?: string }).code ?? 'ERROR';
        results.push({ idempotencyKey: parsed.data.idempotencyKey, ok: false, error: code });
      }
    }
    return { data: results };
  }

  @Post('sessions/:id/correct') @HttpCode(204) @RequirePermissions('attendance.correct')
  correct(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(z.object({ studentId: z.string().uuid(), status: z.enum(['PRESENT', 'LATE', 'ABSENT', 'EXCUSED', 'CHECKED_OUT', 'EARLY_DEPARTURE', 'CORRECTED']), reason: z.string().min(3).max(500) }))) b: { studentId: string; status: string; reason: string }) {
    return this.svc.correct(a, id, b.studentId, b.status, b.reason);
  }

  @Get('students/:id')
  async history(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() }))) q: { from?: Date; to?: Date }) {
    return { data: await this.svc.studentHistory(a, id, q.from, q.to) };
  }

  @Get('records') @RequirePermissions('attendance.read')
  records(@Auth() a: AuthContext, @Query(new ZodPipe(paginationSchema.extend({ q: z.string().max(80).optional(), status: z.enum(['PRESENT', 'LATE', 'ABSENT', 'EXCUSED', 'CHECKED_IN', 'CHECKED_OUT', 'EARLY_DEPARTURE', 'MISSING_CHECKOUT', 'CORRECTED', 'PENDING_VERIFICATION']).optional(), classId: z.string().uuid().optional(), from: z.coerce.date().optional(), to: z.coerce.date().optional() }))) q: any) {
    return this.svc.records(a, q);
  }

  @Get('corrections') @RequirePermissions('attendance.read')
  corrections(@Auth() a: AuthContext, @Query(new ZodPipe(paginationSchema.extend({ q: z.string().max(80).optional(), from: z.coerce.date().optional(), to: z.coerce.date().optional() }))) q: any) {
    return this.svc.corrections(a, q);
  }

  @Get('live') @RequirePermissions('attendance.read')
  async live(@Auth() a: AuthContext) { return { data: await this.svc.live(a) }; }

  @Get('reports/summary') @RequirePermissions('attendance.read')
  async reportsSummary(
    @Auth() a: AuthContext,
    @Query(new ZodPipe(z.object({
      from: z.coerce.date(),
      to: z.coerce.date(),
      branchId: z.string().uuid().optional(),
      classId: z.string().uuid().optional(),
      studentId: z.string().uuid().optional(),
    }))) q: { from: Date; to: Date; branchId?: string; classId?: string; studentId?: string },
  ) {
    return { data: await this.svc.reportsSummary(a, q) };
  }

  @Get('reports/classes/:id') @RequirePermissions('attendance.read')
  async report(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(z.object({ from: z.coerce.date(), to: z.coerce.date() }))) q: { from: Date; to: Date }) {
    return { data: await this.svc.classReport(a, id, q.from, q.to) };
  }
}
