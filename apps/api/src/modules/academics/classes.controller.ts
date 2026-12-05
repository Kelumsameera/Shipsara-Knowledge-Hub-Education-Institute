import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { paginationSchema, lkPhone } from '@skh/validation';
import { Auth, AuthContext, RequirePermissions, ZodPipe } from '../../common/core';
import { ClassesService } from './classes.service';

const hm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const classSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,30}$/), nameEn: z.string().trim().min(2).max(120), nameSi: z.string().max(120).optional().nullable(),
  branchId: z.string().uuid(), subjectId: z.string().uuid(), gradeId: z.string().uuid().optional().nullable(), academicYearId: z.string().uuid().optional().nullable(),
  mode: z.enum(['PHYSICAL', 'ONLINE', 'HYBRID']).default('PHYSICAL'), capacity: z.number().int().min(1).max(2000),
  monthlyFee: z.number().int().min(0).max(100_000_000), medium: z.enum(['SINHALA', 'ENGLISH', 'TAMIL']).default('SINHALA'),
  isActive: z.boolean().optional(), isPublic: z.boolean().optional(), descriptionEn: z.string().max(4000).optional().nullable(), descriptionSi: z.string().max(4000).optional().nullable(),
  teacherIds: z.array(z.string().uuid()).max(10).optional(),
});
const scheduleSchema = z.object({ classroomId: z.string().uuid().optional().nullable(), dayOfWeek: z.number().int().min(0).max(6), startTime: hm, endTime: hm, validFrom: z.coerce.date(), validUntil: z.coerce.date().optional().nullable(), force: z.boolean().default(false) })
  .refine((s) => s.endTime > s.startTime, { message: 'END_BEFORE_START' });
const range = z.object({ from: z.coerce.date(), to: z.coerce.date(), classId: z.string().uuid().optional(), branchId: z.string().uuid().optional() });
const teacherSchema = z.object({
  fullName: z.string().trim().min(2).max(120), fullNameSi: z.string().max(120).optional().nullable(), email: z.string().email().optional().nullable(), phone: lkPhone.optional().nullable(),
  bio: z.string().max(3000).optional().nullable(), bioSi: z.string().max(3000).optional().nullable(), qualifications: z.string().max(2000).optional().nullable(),
  isPublic: z.boolean().optional(), paymentModel: z.enum(['FIXED_SALARY', 'PER_CLASS', 'PER_STUDENT', 'COMMISSION', 'REVENUE_SHARE']).optional(), paymentRate: z.number().int().min(0).optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
});

@ApiTags('classes')
@Controller()
export class ClassesController {
  constructor(private svc: ClassesService) {}

  @Get('classes') @RequirePermissions('classes.read')
  list(@Auth() a: AuthContext, @Query(new ZodPipe(paginationSchema.extend({ branchId: z.string().uuid().optional(), subjectId: z.string().uuid().optional(), gradeId: z.string().uuid().optional(), mode: z.string().optional(), mine: z.coerce.boolean().optional() }))) q: any) { return this.svc.list(a, q); }

  @Get('classes/:id') @RequirePermissions('classes.read')
  async get(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) { return { data: await this.svc.get(a, id) }; }

  @Post('classes') @RequirePermissions('classes.manage')
  async create(@Auth() a: AuthContext, @Body(new ZodPipe(classSchema)) b: any) { return { data: await this.svc.create(a, b) }; }

  @Patch('classes/:id') @RequirePermissions('classes.manage')
  async update(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(classSchema.partial())) b: any) { return { data: await this.svc.update(a, id, b) }; }

  @Get('classes/:id/roster') @RequirePermissions('classes.read')
  async roster(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) { return { data: await this.svc.roster(a, id) }; }

  @Post('classes/:id/schedules') @RequirePermissions('schedules.manage')
  async addSchedule(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(scheduleSchema)) b: any) {
    const { force, ...s } = b; return { data: await this.svc.addSchedule(a, id, s, force) };
  }

  @Delete('schedules/:id') @HttpCode(204) @RequirePermissions('schedules.manage')
  removeSchedule(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) { return this.svc.removeSchedule(a, id); }

  @Post('classes/:id/sessions/generate') @RequirePermissions('schedules.manage')
  async generate(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ from: ymd, to: ymd }))) b: { from: string; to: string }) {
    return { data: await this.svc.generateForClass(a, id, b.from, b.to) };
  }

  @Post('classes/:id/sessions') @RequirePermissions('sessions.manage')
  async createSession(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ date: ymd, startTime: hm, endTime: hm, classroomId: z.string().uuid().optional().nullable(), kind: z.enum(['REGULAR', 'SPECIAL', 'REVISION', 'TRIAL']).default('SPECIAL') }))) b: any) {
    return { data: await this.svc.createSession(a, id, b) };
  }

  @Get('sessions') @RequirePermissions('classes.read')
  async sessions(@Auth() a: AuthContext, @Query(new ZodPipe(range)) q: any) { return { data: await this.svc.sessions(a, q) }; }

  @Post('sessions/:id/cancel') @HttpCode(204) @RequirePermissions('sessions.manage')
  cancel(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ reason: z.string().min(3).max(300) }))) b: { reason: string }) { return this.svc.cancelSession(a, id, b.reason); }

  @Post('sessions/:id/reschedule') @RequirePermissions('sessions.manage')
  async reschedule(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ date: ymd, startTime: hm, endTime: hm, classroomId: z.string().uuid().optional().nullable(), reason: z.string().min(3).max(300) }))) b: any) {
    const { reason, ...to } = b; return { data: await this.svc.rescheduleSession(a, id, to, reason) };
  }

  @Post('sessions/:id/substitute') @HttpCode(204) @RequirePermissions('sessions.manage')
  substitute(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ teacherId: z.string().uuid().nullable() }))) b: { teacherId: string | null }) { return this.svc.setSubstitute(a, id, b.teacherId); }

  @Get('students/:id/timetable')
  async timetable(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(z.object({ from: z.coerce.date(), to: z.coerce.date() }))) q: { from: Date; to: Date }) {
    return { data: await this.svc.studentTimetable(a, id, q.from, q.to) };
  }

  @Post('students/:id/transfer') @RequirePermissions('enrollments.manage')
  async transfer(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ fromClassId: z.string().uuid(), toClassId: z.string().uuid() }))) b: { fromClassId: string; toClassId: string }) {
    return { data: await this.svc.transfer(a, id, b.fromClassId, b.toClassId) };
  }

  @Get('teachers') @RequirePermissions('teachers.read')
  async teachers(@Auth() a: AuthContext, @Query(new ZodPipe(z.object({ q: z.string().max(100).optional() }))) q: { q?: string }) { return { data: await this.svc.listTeachers(a, q) }; }

  @Post('teachers') @RequirePermissions('teachers.manage')
  async createTeacher(@Auth() a: AuthContext, @Body(new ZodPipe(teacherSchema)) b: any) { return { data: await this.svc.createTeacher(a, b) }; }

  @Patch('teachers/:id') @RequirePermissions('teachers.manage')
  async updateTeacher(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(teacherSchema.omit({ email: true, phone: true, branchId: true }).partial())) b: any) { return { data: await this.svc.updateTeacher(a, id, b) }; }

  @Get('me/teaching')
  async teaching(@Auth() a: AuthContext, @Query(new ZodPipe(z.object({ from: z.coerce.date(), to: z.coerce.date() }))) q: { from: Date; to: Date }) { return { data: await this.svc.myTeaching(a, q.from, q.to) }; }
}
