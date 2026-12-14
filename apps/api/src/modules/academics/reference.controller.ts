import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z, ZodTypeAny } from 'zod';
import { paginationSchema } from '@skh/validation';
import { Auth, AuthContext, PrismaService, ZodPipe, patchOf, Errors, audit, narrowBranch } from '../../common/core';

const date = z.coerce.date();
const lkPhoneOpt = z.string().max(20).optional().nullable();

/**
 * Simple reference entities share one controller. Each declares its Prisma delegate, validation,
 * permissions and whether it is branch-scoped. Deleting is refused when other records depend on the row.
 */
interface Entity { model: string; create: z.ZodObject<any>; read: string; manage: string; branchField?: string; search?: string[]; orderBy?: Record<string, 'asc' | 'desc'> }
const ENTITIES: Record<string, Entity> = {
  branches: {
    model: 'branch', read: 'branches.read', manage: 'branches.manage', search: ['name', 'code'], orderBy: { name: 'asc' },
    create: z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,12}$/), name: z.string().trim().min(2).max(120), nameSi: z.string().max(120).optional().nullable(), address: z.string().max(300).optional().nullable(), phone: lkPhoneOpt, email: z.string().email().optional().nullable(), isActive: z.boolean().optional() }),
  },
  classrooms: {
    model: 'classroom', read: 'academics.read', manage: 'branches.manage', branchField: 'branchId', search: ['name'], orderBy: { name: 'asc' },
    create: z.object({ branchId: z.string().uuid(), name: z.string().trim().min(1).max(60), capacity: z.number().int().min(1).max(1000), facilities: z.array(z.string().max(40)).max(20).default([]), status: z.enum(['AVAILABLE', 'MAINTENANCE', 'UNAVAILABLE']).optional() }),
  },
  'academic-years': {
    model: 'academicYear', read: 'academics.read', manage: 'academics.manage', orderBy: { startDate: 'desc' },
    create: z.object({ name: z.string().trim().min(4).max(20), startDate: date, endDate: date, isCurrent: z.boolean().optional() }),
  },
  terms: {
    model: 'term', read: 'academics.read', manage: 'academics.manage', orderBy: { startDate: 'asc' },
    create: z.object({ academicYearId: z.string().uuid(), name: z.string().trim().min(1).max(40), startDate: date, endDate: date }),
  },
  grades: {
    model: 'grade', read: 'academics.read', manage: 'academics.manage', search: ['nameEn', 'code'], orderBy: { sortOrder: 'asc' },
    create: z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{1,12}$/), nameEn: z.string().trim().min(1).max(60), nameSi: z.string().trim().min(1).max(60), level: z.enum(['PRIMARY', 'JUNIOR', 'OL', 'AL', 'LANGUAGE', 'ICT', 'STEM', 'PROFESSIONAL', 'CERTIFICATE', 'WORKSHOP']), sortOrder: z.number().int().default(0) }),
  },
  subjects: {
    model: 'subject', read: 'academics.read', manage: 'academics.manage', search: ['nameEn', 'code'], orderBy: { nameEn: 'asc' },
    create: z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,12}$/), nameEn: z.string().trim().min(1).max(80), nameSi: z.string().trim().min(1).max(80) }),
  },
  holidays: {
    model: 'holiday', read: 'academics.read', manage: 'schedules.manage', branchField: 'branchId', orderBy: { date: 'asc' },
    create: z.object({ date, name: z.string().trim().min(2).max(100), branchId: z.string().uuid().optional().nullable() }),
  },
};

function entity(name: string) {
  const e = ENTITIES[name];
  if (!e) throw Errors.notFound();
  return e;
}

@ApiTags('academics')
@Controller('academics')
export class ReferenceController {
  constructor(private db: PrismaService) {}
  private delegate(e: Entity) { return (this.db as unknown as Record<string, any>)[e.model]; }

  private check(a: AuthContext, perm: string) { if (!a.permissions.includes(perm)) throw Errors.forbidden(); }
  private scopeBranch(a: AuthContext, e: Entity, branchId: string | null | undefined) {
    if (!e.branchField || a.branchIds === null) return;
    if (!branchId || !a.branchIds.includes(branchId)) throw Errors.forbidden('BRANCH_SCOPE');
  }

  @Get(':entity')
  async list(@Auth() a: AuthContext, @Param('entity') name: string, @Query(new ZodPipe(paginationSchema.extend({ pageSize: z.coerce.number().int().min(1).max(500).default(100), branchId: z.string().uuid().optional(), academicYearId: z.string().uuid().optional() }))) q: { page: number; pageSize: number; q?: string; branchId?: string; academicYearId?: string }) {
    const e = entity(name); this.check(a, e.read);
    const where: Record<string, unknown> = {};
    if (q.q && e.search) where.OR = e.search.map((f) => ({ [f]: { contains: q.q, mode: 'insensitive' } }));
    if (e.branchField) {
      if (name === 'holidays') {
        // Institute-wide holidays (branchId null) apply everywhere.
        const scope = narrowBranch(a, q.branchId);
        if (scope.branchId !== undefined) where.OR = [{ branchId: null }, scope];
      } else {
        const scope = narrowBranch(a, q.branchId);
        if (scope.branchId !== undefined) where[e.branchField] = scope.branchId;
      }
    }
    if (name === 'branches' && a.branchIds) where.id = { in: a.branchIds };
    if (q.academicYearId && name === 'terms') where.academicYearId = q.academicYearId;
    const [data, total] = await Promise.all([
      this.delegate(e).findMany({ where, orderBy: e.orderBy, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.delegate(e).count({ where }),
    ]);
    return { data, meta: { page: q.page, pageSize: q.pageSize, total } };
  }

  @Post(':entity')
  async create(@Auth() a: AuthContext, @Param('entity') name: string, @Body() body: unknown) {
    const e = entity(name); this.check(a, e.manage);
    const data = new ZodPipe(e.create as ZodTypeAny).transform(body) as Record<string, any>;
    this.scopeBranch(a, e, data[e.branchField ?? '']);
    if ('startDate' in data && data.endDate <= data.startDate) throw Errors.badRequest('END_BEFORE_START');
    const row = await this.db.$transaction(async (tx) => {
      if (name === 'academic-years' && data.isCurrent) await tx.academicYear.updateMany({ data: { isCurrent: false } });
      const r = await (tx as unknown as Record<string, any>)[e.model].create({ data });
      await audit(tx, a, `${e.model}.created`, e.model, r.id ?? undefined, data);
      return r;
    });
    return { data: row };
  }

  @Patch(':entity/:id')
  async update(@Auth() a: AuthContext, @Param('entity') name: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const e = entity(name); this.check(a, e.manage);
    const before = await this.delegate(e).findUnique({ where: { id } });
    if (!before) throw Errors.notFound();
    this.scopeBranch(a, e, before[e.branchField ?? '']);
    const data = new ZodPipe(patchOf(e.create as z.ZodObject) as ZodTypeAny).transform(body) as Record<string, any>;
    if (e.branchField && data[e.branchField]) this.scopeBranch(a, e, data[e.branchField]);
    const row = await this.db.$transaction(async (tx) => {
      if (name === 'academic-years' && data.isCurrent) await tx.academicYear.updateMany({ where: { NOT: { id } }, data: { isCurrent: false } });
      const r = await (tx as unknown as Record<string, any>)[e.model].update({ where: { id }, data });
      await audit(tx, a, `${e.model}.updated`, e.model, id, { before, after: data });
      return r;
    });
    return { data: row };
  }

  @Delete(':entity/:id') @HttpCode(204)
  async remove(@Auth() a: AuthContext, @Param('entity') name: string, @Param('id', ParseUUIDPipe) id: string) {
    const e = entity(name); this.check(a, e.manage);
    const before = await this.delegate(e).findUnique({ where: { id } });
    if (!before) throw Errors.notFound();
    this.scopeBranch(a, e, before[e.branchField ?? '']);
    try {
      await this.delegate(e).delete({ where: { id } });
    } catch (err) {
      // Foreign-key violation: the row is in use. Deactivate instead of deleting history.
      if ((err as { code?: string }).code === 'P2003') throw Errors.conflict('IN_USE');
      throw err;
    }
    await audit(this.db, a, `${e.model}.deleted`, e.model, id, before);
  }
}

