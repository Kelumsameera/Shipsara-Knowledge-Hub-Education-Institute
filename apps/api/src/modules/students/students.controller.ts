import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { studentRegistrationSchema, paginationSchema, StudentRegistrationInput } from '@skh/validation';
import { Auth, AuthContext, Public, RequirePermissions, ZodPipe } from '../../common/core';
import { StudentsService } from './students.service';

const listQuery = paginationSchema.extend({ status: z.string().optional(), branchId: z.string().uuid().optional() });

@ApiTags('students')
@Controller('students')
export class StudentsController {
  constructor(private svc: StudentsService) {}

  /** Public online application (self or parent). Staff-assisted uses POST /students. */
  @Public() @Post('apply') @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async apply(@Body(new ZodPipe(studentRegistrationSchema)) b: StudentRegistrationInput) {
    const r = await this.svc.register(b, null);
    return { data: { id: r.id, status: r.status } };
  }

  @Post() @RequirePermissions('students.manage')
  async create(@Auth() a: AuthContext, @Body(new ZodPipe(studentRegistrationSchema)) b: StudentRegistrationInput) {
    return { data: await this.svc.register(b, a) };
  }

  @Get() @RequirePermissions('students.read')
  list(@Auth() a: AuthContext, @Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>) { return this.svc.list(a, q); }

  @Get(':id')
  async get(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) { return { data: await this.svc.get(a, id) }; }

  @Patch(':id') @RequirePermissions('students.manage')
  async update(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(studentRegistrationSchema.partial().omit({ consentDataProcessing: true, guardian: true, classIds: true }))) b: Partial<StudentRegistrationInput>) {
    return { data: await this.svc.update(a, id, b) };
  }

  @Post(':id/approve') @RequirePermissions('students.approve')
  async approve(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) { return { data: await this.svc.approve(a, id) }; }

  @Post(':id/reject') @HttpCode(204) @RequirePermissions('students.approve')
  reject(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ reason: z.string().min(3).max(500) }))) b: { reason: string }) {
    return this.svc.reject(a, id, b.reason);
  }

  @Post(':id/status') @HttpCode(204) @RequirePermissions('students.manage')
  status(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(z.object({ status: z.enum(['SUSPENDED', 'ACTIVE', 'WITHDRAWN', 'ALUMNI']), reason: z.string().max(500).optional() }))) b: { status: 'SUSPENDED' | 'ACTIVE' | 'WITHDRAWN' | 'ALUMNI'; reason?: string }) {
    return this.svc.setStatus(a, id, b.status, b.reason);
  }

  @Post(':id/enrollments') @RequirePermissions('enrollments.manage')
  async enroll(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ classId: z.string().uuid() }))) b: { classId: string }) {
    return { data: await this.svc.enroll(a, id, b.classId) };
  }

  @Delete(':id/enrollments/:classId') @HttpCode(204) @RequirePermissions('enrollments.manage')
  withdraw(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Param('classId', ParseUUIDPipe) classId: string) {
    return this.svc.withdrawEnrollment(a, id, classId);
  }
}
