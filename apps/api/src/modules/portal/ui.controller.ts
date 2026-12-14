import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Prisma } from '@skh/database';
import { z } from 'zod';
import { Auth, AuthContext, Errors, PrismaService, RequirePermissions, ZodPipe, audit, branchFilter } from '../../common/core';
import { colomboDay } from '../attendance/attendance.service';

export const THEMES = ['light', 'dark', 'system', 'royal', 'midnight', 'emerald', 'graphite'] as const;
const prefSchema = z.object({
  theme: z.enum(THEMES),
  accentColour: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable(),
  sidebarCollapsed: z.boolean(),
  sidebarStyle: z.enum(['brand', 'light']),
  density: z.enum(['comfortable', 'compact']),
  fontScale: z.number().int().min(90).max(125),
  reducedMotion: z.boolean(),
  radius: z.enum(['small', 'medium', 'large']),
  tableDensity: z.enum(['comfortable', 'compact']),
}).strict();
type Pref = z.infer<typeof prefSchema>;
const BUILT_IN: Pref = { theme: 'light', accentColour: null, sidebarCollapsed: false, sidebarStyle: 'brand', density: 'comfortable', fontScale: 100, reducedMotion: false, radius: 'medium', tableDensity: 'comfortable' };

/** Same limit as the system health page: the worker writes a heartbeat every 30 s. */
const WORKER_STALE_MS = 2 * 60_000;

/** Personal appearance preferences (any signed-in user) and institute defaults (settings.manage). */
@ApiTags('ui')
@Controller()
export class UiController {
  constructor(private db: PrismaService) {}

  private async defaults(): Promise<Pref> {
    const s = await this.db.systemSetting.findUnique({ where: { key: 'ui.defaults' } });
    const parsed = prefSchema.partial().safeParse(s?.value ?? {});
    return { ...BUILT_IN, ...(parsed.success ? parsed.data : {}) };
  }

  @Get('me/preferences')
  async get(@Auth() a: AuthContext) {
    const [d, p] = await Promise.all([this.defaults(), this.db.userPreference.findUnique({ where: { userId: a.userId } })]);
    const { userId: _u, updatedAt, ...mine } = p ?? ({} as Record<string, unknown>);
    return { data: { ...d, ...(p ? mine : {}) }, meta: { defaults: d, personal: !!p, updatedAt: updatedAt ?? null } };
  }

  @Put('me/preferences')
  async put(@Auth() a: AuthContext, @Body(new ZodPipe(prefSchema.partial())) b: Partial<Pref>) {
    const base = await this.get(a);
    const next = { ...base.data, ...b } as Pref;
    const r = await this.db.userPreference.upsert({ where: { userId: a.userId }, create: { userId: a.userId, ...next }, update: next });
    const { userId: _u, updatedAt: _t, ...data } = r;
    return { data };
  }

  /** Reset personal overrides back to the institute defaults. */
  @Put('me/preferences/reset')
  async reset(@Auth() a: AuthContext) {
    await this.db.userPreference.deleteMany({ where: { userId: a.userId } });
    return { data: await this.defaults() };
  }

  @Put('admin/ui-defaults') @RequirePermissions('settings.manage')
  async putDefaults(@Auth() a: AuthContext, @Body(new ZodPipe(prefSchema.partial())) b: Partial<Pref>) {
    const value = { ...(await this.defaults()), ...b };
    await this.db.systemSetting.upsert({ where: { key: 'ui.defaults' }, create: { key: 'ui.defaults', value }, update: { value } });
    await audit(this.db, a, 'settings.ui_defaults_updated', 'SystemSetting', 'ui.defaults', b);
    return { data: value };
  }

  /**
   * Global search across records the caller may already read. Every section is permission-gated and
   * branch-scoped exactly like the list endpoints; teachers only find students in classes they teach.
   */
  @Get('search')
  async search(@Auth() a: AuthContext, @Query('q') raw = '') {
    const q = raw.trim().slice(0, 80);
    if (q.length < 2) return { data: { students: [], teachers: [], classes: [], invoices: [], courses: [] } };
    const has = (p: string) => a.permissions.includes(p);
    const bf = branchFilter(a);
    const ci = { contains: q, mode: 'insensitive' as const };
    const teaching = (a.role === 'TEACHER' || a.role === 'ASSISTANT_TEACHER') ? { teachers: { some: { teacherId: a.teacherId ?? '-' } } } : {};
    const [students, teachers, classes, invoices, courses] = await Promise.all([
      has('students.read') ? this.db.student.findMany({
        where: { ...bf, deletedAt: null, OR: [{ fullNameEn: ci }, { fullNameSi: ci }, { studentNo: ci }],
          ...(Object.keys(teaching).length ? { enrollments: { some: { status: 'ACTIVE', class: teaching } } } : {}) },
        select: { id: true, studentNo: true, fullNameEn: true, fullNameSi: true, status: true }, take: 6 }) : [],
      has('teachers.read') ? this.db.teacher.findMany({ where: { fullName: ci }, select: { id: true, fullName: true }, take: 5 }) : [],
      has('classes.read') ? this.db.class.findMany({ where: { ...bf, ...teaching, OR: [{ nameEn: ci }, { nameSi: ci }, { code: ci }] }, select: { id: true, code: true, nameEn: true, nameSi: true }, take: 5 }) : [],
      has('finance.read') ? this.db.invoice.findMany({ where: { ...bf, number: ci }, select: { id: true, number: true, total: true, status: true, studentId: true }, take: 5 }) : [],
      has('courses.read') || has('courses.manage') ? this.db.course.findMany({ where: { OR: [{ titleEn: ci }, { titleSi: ci }] }, select: { id: true, slug: true, titleEn: true, titleSi: true }, take: 5 }) : [],
    ]);
    return { data: { students, teachers, classes, invoices, courses } };
  }

  /**
   * Dashboard series and widgets. Every number comes from the database in the caller's branch scope;
   * finance figures are only included for users who may read finance. Teachers have their own home page and
   * may only see their own students, so this institute-wide view is closed to them. Message delivery is not
   * tied to a branch, so it is left out for staff limited to some branches.
   */
  @Get('admin/dashboard') @RequirePermissions('students.read')
  async dashboard(@Auth() a: AuthContext, @Query('days') daysRaw?: string) {
    if (a.role === 'TEACHER' || a.role === 'ASSISTANT_TEACHER') throw Errors.forbidden();
    const days = Math.min(Math.max(Number(daysRaw) || 14, 7), 90);
    const bf = branchFilter(a);
    const br = a.branchIds;
    const brSql = br === null ? Prisma.sql`TRUE` : br.length ? Prisma.sql`c."branchId" IN (${Prisma.join(br)})` : Prisma.sql`FALSE`;
    const brStudentSql = br === null ? Prisma.sql`TRUE` : br.length ? Prisma.sql`"branchId" IN (${Prisma.join(br)})` : Prisma.sql`FALSE`;
    const since = new Date(Date.now() - days * 86_400_000);
    const { from, to } = colomboDay(new Date());
    const has = (p: string) => a.permissions.includes(p);
    const finance = has('finance.read');
    const messages = has('notifications.send') && br === null;

    const examWhere = { status: { in: ['SCHEDULED', 'OPEN'] as ('SCHEDULED' | 'OPEN')[] }, startsAt: { gte: new Date(Date.now() - 86_400_000) }, OR: [{ classId: null }, { class: bf }] };
    const [attendance, registrations, byGrade, bySubject, deliveries, todaySchedule, recentStudents, upcomingExams, activity, failedDeliveries, upcomingExamCount, last24h, system] = await Promise.all([
      this.db.$queryRaw<{ day: string; status: string; n: bigint }[]>`
        SELECT to_char(date_trunc('day', s."startsAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Colombo'), 'YYYY-MM-DD') AS day, a.status::text AS status, count(*) AS n
        FROM "AttendanceSummary" a JOIN "ClassSession" s ON s.id = a."sessionId" JOIN "Class" c ON c.id = s."classId"
        WHERE s."startsAt" >= ${since} AND ${brSql} GROUP BY 1, 2 ORDER BY 1`,
      this.db.$queryRaw<{ month: string; n: bigint }[]>`
        SELECT to_char(date_trunc('month', "registeredAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Colombo'), 'YYYY-MM') AS month, count(*) AS n
        FROM "Student" WHERE "registeredAt" >= now() - interval '6 months' AND "deletedAt" IS NULL AND ${brStudentSql} GROUP BY 1 ORDER BY 1`,
      this.db.$queryRaw<{ name: string; nameSi: string | null; n: bigint }[]>`
        SELECT coalesce(g."nameEn", 'Other') AS name, g."nameSi" AS "nameSi", count(*) AS n FROM "Enrollment" e JOIN "Class" c ON c.id = e."classId" LEFT JOIN "Grade" g ON g.id = c."gradeId"
        WHERE e.status = 'ACTIVE' AND ${brSql} GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 10`,
      this.db.$queryRaw<{ name: string; nameSi: string | null; n: bigint }[]>`
        SELECT sb."nameEn" AS name, sb."nameSi" AS "nameSi", count(*) AS n FROM "Enrollment" e JOIN "Class" c ON c.id = e."classId" JOIN "Subject" sb ON sb.id = c."subjectId"
        WHERE e.status = 'ACTIVE' AND ${brSql} GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 10`,
      messages ? this.db.notificationDelivery.groupBy({ by: ['channel', 'status'], where: { createdAt: { gte: since } }, _count: true }) : [],
      this.db.classSession.findMany({ where: { startsAt: { gte: from, lt: to }, class: bf }, orderBy: { startsAt: 'asc' }, take: 12,
        select: { id: true, startsAt: true, endsAt: true, status: true, kind: true, attendanceOpen: true, class: { select: { nameEn: true, nameSi: true, mode: true } }, classroom: { select: { name: true } }, _count: { select: { attendanceSummaries: { where: { status: { in: ['CHECKED_IN', 'LATE', 'PRESENT', 'CHECKED_OUT'] } } } } } } }),
      this.db.student.findMany({ where: { ...bf, deletedAt: null }, orderBy: { registeredAt: 'desc' }, take: 6, select: { id: true, studentNo: true, fullNameEn: true, fullNameSi: true, status: true, registeredAt: true } }),
      this.db.examination.findMany({ where: examWhere, orderBy: { startsAt: 'asc' }, take: 5, select: { id: true, titleEn: true, titleSi: true, startsAt: true, status: true, class: { select: { nameEn: true, nameSi: true } } } }),
      has('audit.read') ? this.db.auditLog.findMany({ where: br === null ? {} : { OR: [{ branchId: null }, { branchId: { in: br } }] }, orderBy: { createdAt: 'desc' }, take: 8, select: { id: true, action: true, resource: true, createdAt: true, actor: { select: { displayName: true } } } }) : [],
      messages ? this.db.notificationDelivery.findMany({ where: { status: 'FAILED', createdAt: { gte: since } }, orderBy: { createdAt: 'desc' }, take: 5, select: { id: true, channel: true, lastError: true, createdAt: true, notification: { select: { event: true } } } }) : [],
      this.db.examination.count({ where: examWhere }),
      messages ? this.db.notificationDelivery.groupBy({ by: ['status'], where: { createdAt: { gte: new Date(Date.now() - 86_400_000) } }, _count: true }) : null,
      has('settings.manage') ? this.systemHealth(has('backups.manage')) : null,
    ]);
    const sum24h = (...statuses: string[]) => ((last24h ?? []) as { status: string; _count: number }[]).filter((r) => statuses.includes(r.status)).reduce((n, r) => n + r._count, 0);

    let money: unknown = null;
    if (finance) {
      // A partly refunded payment stays COMPLETED, so refunds already given are taken off the month it was paid in.
      const [income, outstanding, paidVsDue, subs, recentPayments] = await Promise.all([
        this.db.$queryRaw<{ month: string; amount: bigint }[]>`
          SELECT to_char(date_trunc('month', p."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Colombo'), 'YYYY-MM') AS month,
            sum(p.amount - coalesce((SELECT sum(r.amount) FROM "Refund" r WHERE r."paymentId" = p.id AND r.status = 'PROCESSED'), 0)) AS amount
          FROM "Payment" p JOIN "Student" st ON st.id = p."studentId"
          WHERE p.status = 'COMPLETED' AND p."createdAt" >= now() - interval '6 months' AND ${br === null ? Prisma.sql`TRUE` : br.length ? Prisma.sql`st."branchId" IN (${Prisma.join(br)})` : Prisma.sql`FALSE`}
          GROUP BY 1 ORDER BY 1`,
        this.db.invoice.aggregate({ where: { ...bf, status: { in: ['ISSUED', 'PARTIALLY_PAID'] } }, _sum: { total: true, paidAmount: true }, _count: true }),
        this.db.invoice.aggregate({ where: { ...bf, status: { in: ['ISSUED', 'PARTIALLY_PAID', 'PAID'] }, issuedAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, _sum: { total: true, paidAmount: true } }),
        this.db.subscription.groupBy({ by: ['status'], where: { student: bf }, _count: true }),
        this.db.payment.findMany({ where: { status: 'COMPLETED', student: bf }, orderBy: { createdAt: 'desc' }, take: 6, select: { id: true, amount: true, method: true, receiptNo: true, createdAt: true, student: { select: { fullNameEn: true, fullNameSi: true, studentNo: true } } } }),
      ]);
      const thisMonth = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7); // Asia/Colombo is UTC+05:30
      money = {
        incomeThisMonth: Number(income.find((r) => r.month === thisMonth)?.amount ?? 0),
        activeSubscriptions: subs.filter((s) => s.status === 'ACTIVE' || s.status === 'GRACE_PERIOD').reduce((n, s) => n + s._count, 0),
        incomeByMonth: income.map((r) => ({ month: r.month, amount: Number(r.amount) })),
        outstanding: { amount: (outstanding._sum.total ?? 0) - (outstanding._sum.paidAmount ?? 0), invoices: outstanding._count },
        last30: { billed: paidVsDue._sum.total ?? 0, paid: paidVsDue._sum.paidAmount ?? 0 },
        subscriptions: Object.fromEntries(subs.map((s) => [s.status, s._count])),
        recentPayments,
      };
    }

    const att: Record<string, Record<string, number>> = {};
    for (const r of attendance) (att[r.day] ??= {})[r.status] = Number(r.n);
    return {
      data: {
        days,
        attendanceByDay: Object.entries(att).map(([day, c]) => ({
          day, present: (c.PRESENT ?? 0) + (c.CHECKED_IN ?? 0) + (c.CHECKED_OUT ?? 0), late: c.LATE ?? 0, absent: c.ABSENT ?? 0, missingCheckout: c.MISSING_CHECKOUT ?? 0,
        })),
        registrationsByMonth: registrations.map((r) => ({ month: r.month, count: Number(r.n) })),
        enrolmentByGrade: byGrade.map((r) => ({ name: r.name, nameSi: r.nameSi, count: Number(r.n) })),
        enrolmentBySubject: bySubject.map((r) => ({ name: r.name, nameSi: r.nameSi, count: Number(r.n) })),
        deliveries: (deliveries as { channel: string; status: string; _count: number }[]).map((d) => ({ channel: d.channel, status: d.status, count: d._count })),
        todaySchedule, recentStudents, upcomingExams, upcomingExamCount, activity, failedDeliveries,
        // Development and skipped messages never left the system, so they are not counted as sent.
        deliveries24h: last24h && { sent: sum24h('SENT', 'DELIVERED'), failed: sum24h('FAILED'), queued: sum24h('QUEUED', 'PROCESSING'), notSent: sum24h('DEV_LOGGED', 'SKIPPED') },
        system,
        finance: money,
      },
    };
  }

  /**
   * Short system state for the dashboard, with the same permission as the system health page. Reaching this
   * code proves the database answers. Backups are read from the audit log, which survives a redeploy.
   */
  private async systemHealth(backups: boolean) {
    const t0 = Date.now();
    await this.db.$queryRaw`SELECT 1`;
    const latencyMs = Date.now() - t0;
    const worker = await this.db.systemSetting.findUnique({ where: { key: 'worker.status' } });
    const beat = (worker?.value as { heartbeatAt?: string } | null)?.heartbeatAt ?? null;
    let backup: { at: Date | null; storedRemote: boolean; lastFailedAt: Date | null } | null = null;
    if (backups) {
      const last = (action: string) => this.db.auditLog.findFirst({ where: { action }, orderBy: { createdAt: 'desc' }, select: { resourceId: true, createdAt: true } });
      const [done, failed, deleted] = await Promise.all([
        this.db.auditLog.findMany({ where: { action: 'backup.completed' }, orderBy: { createdAt: 'desc' }, take: 50, select: { resourceId: true, createdAt: true } }),
        last('backup.failed'),
        this.db.auditLog.findMany({ where: { action: 'backup.deleted' }, orderBy: { createdAt: 'desc' }, take: 200, select: { resourceId: true } }),
      ]);
      const gone = new Set(deleted.map((d) => d.resourceId));
      const newest = done.find((d) => !gone.has(d.resourceId));
      const remote = newest && await this.db.auditLog.findFirst({ where: { action: 'backup.stored_remote', resourceId: newest.resourceId }, select: { id: true } });
      backup = { at: newest?.createdAt ?? null, storedRemote: !!remote, lastFailedAt: failed && (!newest || failed.createdAt > newest.createdAt) ? failed.createdAt : null };
    }
    return {
      database: { status: 'UP', latencyMs },
      worker: { status: !beat ? 'NEVER_STARTED' : Date.now() - new Date(beat).getTime() > WORKER_STALE_MS ? 'STALE' : 'RUNNING', heartbeatAt: beat },
      backup,
    };
  }
}
