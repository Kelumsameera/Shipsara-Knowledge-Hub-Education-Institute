import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import {
  paginationSchema,
  visitLookupSchema,
  visitScanSchema,
  visitManualSchema,
  visitCorrectionSchema,
  visitVoidSchema,
  visitTypeCreateSchema,
  visitTypePatchSchema,
  type VisitScanInput,
  type VisitManualInput,
  type VisitCorrectionInput,
} from '@skh/validation';
import { Auth, AuthContext, RequirePermissions, ZodPipe } from '../../common/core';
import { VisitsService } from './visits.service';
import type { Response } from 'express';

const templateSchema = z.object({
  event: z.enum(['VISIT_ARRIVAL', 'VISIT_DEPARTURE', 'VISIT_EXTENDED']),
  locale: z.enum(['si', 'en']),
  body: z
    .string()
    .trim()
    .min(10)
    .max(480)
    .refine(
      (value) =>
        ['studentName', 'time', 'purpose'].every((k) => value.includes('{{' + k + '}}')) &&
        !/[{}]/.test(value.replace(/{{(studentName|time|purpose)}}/g, '')),
    ),
});
const listTypesQuery = z.object({
  includeInactive: z
    .enum(['true', 'false'])
    .transform((x) => x === 'true')
    .optional(),
});

const liveQuery = z.object({ branchId: z.string().uuid().optional() });

const recordsQuery = paginationSchema.extend({
  q: z.string().trim().max(80).optional(),
  status: z.enum(['ACTIVE', 'CLOSED', 'CANCELLED']).optional(),
  visitTypeId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  studentId: z.string().uuid().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

const reportQuery = z.object({
  q: z.string().trim().max(80).optional(),
  from: z.coerce.date(),
  to: z.coerce.date(),
  branchId: z.string().uuid().optional(),
  visitTypeId: z.string().uuid().optional(),
  studentId: z.string().uuid().optional(),
});

const historyQuery = z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() });

@ApiTags('visits')
@Controller('visits')
export class VisitsController {
  constructor(private svc: VisitsService) {}

  @Get('templates')
  @RequirePermissions('settings.manage')
  async templates() {
    return { data: await this.svc.templates() };
  }

  @Post('templates')
  @RequirePermissions('settings.manage')
  async saveTemplate(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(templateSchema)) body: z.infer<typeof templateSchema>,
  ) {
    return { data: await this.svc.saveTemplate(auth, body) };
  }

  // ── Visit purposes ────────────────────────────────────

  @Get('branches')
  @RequirePermissions('visits.read')
  async branches(@Auth() auth: AuthContext) {
    return { data: await this.svc.branches(auth) };
  }

  @Get('types')
  @RequirePermissions('visits.read')
  async types(@Auth() a: AuthContext, @Query(new ZodPipe(listTypesQuery)) q: { includeInactive?: boolean }) {
    return { data: await this.svc.listTypes(a, Boolean(q.includeInactive)) };
  }

  @Post('types')
  @HttpCode(201)
  @RequirePermissions('visits.manage')
  async createType(
    @Auth() a: AuthContext,
    @Body(new ZodPipe(visitTypeCreateSchema)) b: z.infer<typeof visitTypeCreateSchema>,
  ) {
    return { data: await this.svc.createType(a, b) };
  }

  @Patch('types/:id')
  @RequirePermissions('visits.manage')
  async updateType(
    @Auth() a: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(visitTypePatchSchema)) b: z.infer<typeof visitTypePatchSchema>,
  ) {
    return { data: await this.svc.updateType(a, id, b) };
  }

  @Get('search')
  @RequirePermissions('visits.scan')
  async search(@Auth() auth: AuthContext, @Query('q', new ZodPipe(z.string().trim().min(2).max(80))) q: string) {
    return { data: await this.svc.search(auth, q) };
  }

  // ── Scanner ───────────────────────────────────────────

  /** Identify a student and show current presence and today's visits. Records nothing. */
  @Post('lookup')
  @HttpCode(200)
  @RequirePermissions('visits.scan')
  async lookup(
    @Auth() a: AuthContext,
    @Body(new ZodPipe(visitLookupSchema)) b: { qr?: string; studentNo?: string },
  ) {
    return { data: await this.svc.lookup(a, b) };
  }

  /** Photo for the scanner's confirmation card; authorised with the same object-level check as the lookup. */
  @Get('students/:id/photo')
  @RequirePermissions('visits.scan')
  photo(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    return this.svc.studentPhoto(a, id, res);
  }

  @Post('scan')
  @HttpCode(200)
  @RequirePermissions('visits.scan')
  async scan(@Auth() a: AuthContext, @Body(new ZodPipe(visitScanSchema)) b: VisitScanInput) {
    return { data: await this.svc.scan(a, b) };
  }

  /** Manual check-in/out by student picker. The same outbox and message flow as a scan; staff and reason recorded. */
  @Post('manual')
  @HttpCode(200)
  @RequirePermissions('visits.scan')
  async manual(@Auth() a: AuthContext, @Body(new ZodPipe(visitManualSchema)) b: VisitManualInput) {
    return { data: await this.svc.manual(a, b) };
  }

  // ── Corrections (append-only) ─────────────────────────

  @Post(':id/correct')
  @RequirePermissions('visits.manage')
  async correct(
    @Auth() a: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(visitCorrectionSchema)) b: VisitCorrectionInput,
  ) {
    return { data: await this.svc.correct(a, id, b) };
  }

  /** Cancels a visit without deleting it. History and events are kept. */
  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermissions('visits.manage')
  async cancel(
    @Auth() a: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(visitVoidSchema)) b: { reason: string; confirm: true },
  ) {
    return { data: await this.svc.cancel(a, id, b) };
  }

  /** Staff explicitly confirm physical departure now. */
  @Post(':id/close-missing')
  @HttpCode(200)
  @RequirePermissions('visits.manage')
  async closeMissing(
    @Auth() a: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(visitVoidSchema)) b: { reason: string; confirm: true },
  ) {
    return { data: await this.svc.closeMissing(a, id, b) };
  }

  // ── Presence, history and reports ─────────────────────

  @Get('live')
  @RequirePermissions('visits.read')
  async live(@Auth() a: AuthContext, @Query(new ZodPipe(liveQuery)) q: { branchId?: string }) {
    return { data: await this.svc.live(a, q) };
  }

  @Get('records')
  @RequirePermissions('visits.read')
  records(@Auth() a: AuthContext, @Query(new ZodPipe(recordsQuery)) q: z.infer<typeof recordsQuery>) {
    return this.svc.records(a, q);
  }

  @Get('reports/summary')
  @RequirePermissions('visits.read')
  async report(
    @Auth() a: AuthContext,
    @Query(new ZodPipe(reportQuery))
    q: { from: Date; to: Date; branchId?: string; visitTypeId?: string; studentId?: string },
  ) {
    return { data: await this.svc.report(a, q) };
  }

  /** One student's visit history. Parents and students only reach their own records through AccessService. */
  @Get('students/:id/history')
  async history(
    @Auth() a: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodPipe(historyQuery)) q: { from?: Date; to?: Date },
  ) {
    return { data: await this.svc.studentHistory(a, id, q.from, q.to) };
  }
}
