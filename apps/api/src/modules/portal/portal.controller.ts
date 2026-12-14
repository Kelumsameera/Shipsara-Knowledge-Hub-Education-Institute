import { Body, Controller, Get, HttpCode, Ip, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { createHash } from 'node:crypto';
import { sendEventSoon } from '../../common/dispatch';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Auth, AuthContext, PrismaService, Public, RequirePermissions, ZodPipe, Errors, audit, branchFilter, AppError } from '../../common/core';
import { AccessService } from '../../common/access.service';
import { colomboDay } from '../attendance/attendance.service';

/** Public, unauthenticated catalogue for the website. Only data marked public is exposed. */
const contactBody = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().max(254).regex(/^[^\s@<>,;"']+@[^\s@<>,;"']+\.[A-Za-z]{2,}$/),
  phone: z.string().trim().max(20).regex(/^[+\d][\d\s-]{6,19}$/).optional().or(z.literal('')),
  message: z.string().trim().min(5).max(2000),
  website: z.string().max(200).optional(), // honeypot: real visitors leave it empty; bots get a silent 202
});

const opt = (n: number) => z.string().trim().max(n).optional().nullable().transform((v) => v || null);
const cmsPageBody = z.object({
  titleEn: z.string().trim().min(1).max(200), titleSi: opt(200),
  bodyEn: z.string().max(50_000), bodySi: z.string().max(50_000).optional().nullable(),
  isPublished: z.boolean(),
  seoTitleEn: opt(70), seoTitleSi: opt(70), seoDescEn: opt(170), seoDescSi: opt(170),
  heroImage: z.string().trim().max(500).regex(/^(\/[\w\-./]+|https:\/\/[^\s"'<>]+)$/).optional().nullable().or(z.literal('')).transform((v) => v || null),
});

@ApiTags('public')

@Controller('public')
export class PublicController {
  constructor(private db: PrismaService) {}

  /**
   * Public contact form. Not a relay: the institute inbox is fixed server-side, and the sender's own address only
   * receives a fixed acknowledgement (their text is never echoed back to them). Limited per IP and per address.
   */
  @Public() @Post('contact') @HttpCode(202) @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async contact(@Body(new ZodPipe(contactBody)) b: z.infer<typeof contactBody>, @Ip() ip: string) {
    if (b.website) return { data: { received: true } }; // bot: accept silently, send nothing
    const ipHash = createHash('sha256').update(`contact:${ip ?? ''}`).digest('hex').slice(0, 32);
    const day = new Date(Date.now() - 86_400_000);
    const [byIp, byEmail] = await Promise.all([
      this.db.contactMessage.count({ where: { ipHash, createdAt: { gt: day } } }),
      this.db.contactMessage.count({ where: { email: b.email, createdAt: { gt: day } } }),
    ]);
    if (byIp >= 10 || byEmail >= 3) throw new AppError(429, 'TOO_MANY_MESSAGES');
    const m = await this.db.$transaction(async (tx) => {
      const row = await tx.contactMessage.create({ data: { name: b.name, email: b.email, phone: b.phone || null, message: b.message, ipHash } });
      await tx.outboxEvent.create({ data: { type: 'contact.submitted', payload: { contactId: row.id, eventId: `contact-${row.id}` }, dedupeKey: `contact.submitted:${row.id}` } });
      return row;
    });
    sendEventSoon(this.db, `contact.submitted:${m.id}`);
    return { data: { received: true } };
  }

  @Public() @Get('catalog')
  async catalog() {
    const [branches, grades, subjects] = await Promise.all([
      this.db.branch.findMany({ where: { isActive: true }, select: { id: true, code: true, name: true, nameSi: true, address: true, phone: true, email: true }, orderBy: { name: 'asc' } }),
      this.db.grade.findMany({ select: { id: true, code: true, nameEn: true, nameSi: true, level: true }, orderBy: { sortOrder: 'asc' } }),
      this.db.subject.findMany({ select: { id: true, code: true, nameEn: true, nameSi: true }, orderBy: { nameEn: 'asc' } }),
    ]);
    return { data: { branches, grades, subjects } };
  }

  @Public() @Get('classes')
  async classes(@Query(new ZodPipe(z.object({ gradeId: z.string().uuid().optional(), subjectId: z.string().uuid().optional(), mode: z.enum(['PHYSICAL', 'ONLINE', 'HYBRID']).optional(), branchId: z.string().uuid().optional() }))) q: Record<string, string | undefined>) {
    const rows = await this.db.class.findMany({
      where: { isActive: true, isPublic: true, ...(q.gradeId ? { gradeId: q.gradeId } : {}), ...(q.subjectId ? { subjectId: q.subjectId } : {}), ...(q.mode ? { mode: q.mode as never } : {}), ...(q.branchId ? { branchId: q.branchId } : {}) },
      select: {
        id: true, code: true, nameEn: true, nameSi: true, mode: true, medium: true, monthlyFee: true, capacity: true, descriptionEn: true, descriptionSi: true, imageKey: true,
        subject: { select: { code: true, nameEn: true, nameSi: true } }, grade: { select: { id: true, nameEn: true, nameSi: true } }, branch: { select: { name: true, nameSi: true } },
        schedules: { where: { OR: [{ validUntil: null }, { validUntil: { gte: new Date() } }] }, select: { dayOfWeek: true, startTime: true, endTime: true } },
        teachers: { where: { teacher: { isPublic: true } }, select: { teacher: { select: { id: true, fullName: true, fullNameSi: true } } } },
        _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } },
      },
      orderBy: [{ grade: { sortOrder: 'asc' } }, { nameEn: 'asc' }],
    });
    return { data: rows.map(({ _count, capacity, ...c }) => ({ ...c, seatsLeft: Math.max(0, capacity - _count.enrollments) })) };
  }

  @Public() @Get('teachers')
  async teachers() {
    // Only teachers the institute has marked public, and only the profile text the institute entered.
    return { data: await this.db.teacher.findMany({ where: { isPublic: true }, select: { id: true, fullName: true, fullNameSi: true, bio: true, bioSi: true, qualifications: true, subjects: true, subjectsSi: true, photoKey: true, classTeachers: { where: { class: { isActive: true, isPublic: true } }, select: { class: { select: { nameEn: true, nameSi: true } } } } }, orderBy: { fullName: 'asc' } }) };
  }

  @Public() @Get('announcements')
  async announcements() {
    return { data: await this.db.announcement.findMany({ where: { audience: 'PUBLIC', publishAt: { lte: new Date() } }, orderBy: { publishAt: 'desc' }, take: 10, select: { id: true, titleEn: true, titleSi: true, bodyEn: true, bodySi: true, publishAt: true, isEmergency: true } }) };
  }

  /** Which text pages exist, for the sitemap. */
  @Public() @Get('pages')
  async pageList() { return { data: await this.db.cmsPage.findMany({ where: { isPublished: true }, select: { slug: true, updatedAt: true }, orderBy: { slug: 'asc' } }) }; }

  @Public() @Get('pages/:slug')
  async page(@Param('slug') slug: string) {
    const p = await this.db.cmsPage.findUnique({ where: { slug } });
    if (!p || !p.isPublished) throw Errors.notFound();
    return { data: p };
  }

  @Public() @Get('settings')
  async settings() {
    const rows = await this.db.systemSetting.findMany({ where: { key: { in: ['institute.contact', 'institute.branding', 'institute.seo'] } } });
    return { data: Object.fromEntries(rows.map((r) => [r.key, r.value])) };
  }
}

/** Data for the logged-in user's own portal. */
@ApiTags('me')
@Controller('me')
export class MeController {
  constructor(private db: PrismaService, private access: AccessService) {}

  @Get('children')
  async children(@Auth() a: AuthContext) {
    if (!a.guardianId) return { data: [] };
    const links = await this.db.studentGuardian.findMany({
      where: { guardianId: a.guardianId, verifiedAt: { not: null } },
      select: { canViewResults: true, canViewFees: true, canPay: true, restricted: true, student: { select: { id: true, studentNo: true, fullNameEn: true, fullNameSi: true, preferredName: true, status: true, grade: { select: { nameEn: true, nameSi: true } } } } },
    });
    return { data: links.map(({ student, ...perm }) => ({ ...student, permissions: perm })) };
  }

  /** One call for the student/parent home screen: today's classes, next class, attendance this month. */
  @Get('students/:id/summary')
  async summary(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.access.assertStudent(a, id, 'view');
    const now = new Date();
    const { from, to } = colomboDay(now);
    const monthStart = new Date(from.getTime() - (Number(new Intl.DateTimeFormat('en', { timeZone: 'Asia/Colombo', day: 'numeric' }).format(now)) - 1) * 86_400_000);
    const sessionSelect = { id: true, startsAt: true, endsAt: true, status: true, class: { select: { id: true, nameEn: true, nameSi: true, mode: true } }, classroom: { select: { name: true } } } as const;
    const enrolled = { class: { enrollments: { some: { studentId: id, status: 'ACTIVE' as const } } } };
    const [student, today, next, month, todayAttendance] = await Promise.all([
      this.db.student.findUniqueOrThrow({ where: { id }, select: { id: true, studentNo: true, fullNameEn: true, fullNameSi: true, preferredName: true, status: true, branch: { select: { name: true, nameSi: true } }, grade: { select: { nameEn: true, nameSi: true } }, enrollments: { where: { status: { in: ['ACTIVE', 'WAITLISTED'] } }, select: { status: true, class: { select: { id: true, nameEn: true, nameSi: true, mode: true } } } } } }),
      this.db.classSession.findMany({ where: { ...enrolled, startsAt: { gte: from, lt: to } }, select: sessionSelect, orderBy: { startsAt: 'asc' } }),
      this.db.classSession.findFirst({ where: { ...enrolled, startsAt: { gte: now }, status: { in: ['SCHEDULED', 'READY', 'LIVE'] } }, select: sessionSelect, orderBy: { startsAt: 'asc' } }),
      this.db.attendanceSummary.groupBy({ by: ['status'], where: { studentId: id, session: { startsAt: { gte: monthStart, lt: to } } }, _count: true }),
      this.db.attendanceSummary.findMany({ where: { studentId: id, session: { startsAt: { gte: from, lt: to } } }, select: { sessionId: true, status: true, checkInAt: true, checkOutAt: true } }),
    ]);
    const counts = Object.fromEntries(month.map((m) => [m.status, m._count]));
    const attendedKeys = ['PRESENT', 'LATE', 'CHECKED_IN', 'CHECKED_OUT', 'EARLY_DEPARTURE', 'MISSING_CHECKOUT'];
    const attended = attendedKeys.reduce((s, k) => s + (counts[k] ?? 0), 0);
    const total = attended + (counts.ABSENT ?? 0) + (counts.EXCUSED ?? 0);
    const att = new Map(todayAttendance.map((t) => [t.sessionId, t]));
    return { data: { student, today: today.map((s) => ({ ...s, attendance: att.get(s.id) ?? null })), next, month: { counts, attended, total, late: counts.LATE ?? 0 } } };
  }
}

/** Admin dashboard numbers, computed from the database in the actor's branch scope. */
@ApiTags('admin')
@Controller('admin')
export class AdminController {
  constructor(private db: PrismaService) {}

  /** Website contact-form messages (ipHash never leaves the server). */
  @Get('contact-messages') @RequirePermissions('cms.manage')
  async contactMessages() {
    return { data: await this.db.contactMessage.findMany({ orderBy: { createdAt: 'desc' }, take: 500, select: { id: true, name: true, email: true, phone: true, message: true, createdAt: true, handledAt: true } }) };
  }

  @Post('contact-messages/:id/handled') @HttpCode(204) @RequirePermissions('cms.manage')
  async contactHandled(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ handled: z.boolean() }))) b: { handled: boolean }) {
    const r = await this.db.contactMessage.updateMany({ where: { id }, data: { handledAt: b.handled ? new Date() : null } });
    if (!r.count) throw Errors.notFound();
    await audit(this.db, a, b.handled ? 'contact.handled' : 'contact.reopened', 'ContactMessage', id, {});
  }

  @Get('stats') @RequirePermissions('students.read')
  async stats(@Auth() a: AuthContext) {
    const bf = branchFilter(a);
    const { from, to } = colomboDay(new Date());
    const thirty = new Date(Date.now() - 30 * 86_400_000);
    const sessionWhere = { startsAt: { gte: from, lt: to }, class: bf };
    const [students, active, applicants, newRegs, teachers, guardians, todaySessions, todayAtt, failedNotifications, queuedNotifications] = await Promise.all([
      this.db.student.count({ where: { ...bf, deletedAt: null, status: { notIn: ['REJECTED', 'APPLICANT'] } } }),
      this.db.student.count({ where: { ...bf, status: 'ACTIVE' } }),
      this.db.student.count({ where: { ...bf, status: 'APPLICANT' } }),
      this.db.student.count({ where: { ...bf, registeredAt: { gte: thirty } } }),
      this.db.teacher.count(),
      this.db.guardian.count({ where: { students: { some: { verifiedAt: { not: null }, student: bf } } } }),
      this.db.classSession.count({ where: { ...sessionWhere, status: { notIn: ['CANCELLED', 'RESCHEDULED'] } } }),
      this.db.attendanceSummary.groupBy({ by: ['status'], where: { session: sessionWhere }, _count: true }),
      this.db.notificationDelivery.count({ where: { status: 'FAILED', createdAt: { gte: thirty } } }),
      this.db.notificationDelivery.count({ where: { status: { in: ['QUEUED', 'PROCESSING'] } } }),
    ]);
    const c = Object.fromEntries(todayAtt.map((x) => [x.status, x._count]));
    return {
      data: {
        students, activeStudents: active, pendingApprovals: applicants, newRegistrations30d: newRegs, teachers, parents: guardians, todayClasses: todaySessions,
        attendanceToday: { checkedIn: (c.CHECKED_IN ?? 0) + (c.LATE ?? 0), late: c.LATE ?? 0, missingCheckout: c.MISSING_CHECKOUT ?? 0, absent: c.ABSENT ?? 0, present: (c.PRESENT ?? 0) + (c.CHECKED_OUT ?? 0) },
        notifications: { failed30d: failedNotifications, queued: queuedNotifications },
        // Finance and subscription figures appear here once those modules are live.
      },
    };
  }

  @Get('cms/pages') @RequirePermissions('cms.manage')
  async pages() { return { data: await this.db.cmsPage.findMany({ orderBy: { slug: 'asc' } }) }; }

  @Put('cms/pages/:slug') @RequirePermissions('cms.manage')
  async savePage(@Auth() a: AuthContext, @Param('slug') slug: string,
    @Body(new ZodPipe(cmsPageBody)) b: z.infer<typeof cmsPageBody>) {
    if (!/^[a-z0-9-]{2,60}$/.test(slug)) throw Errors.badRequest('SLUG');
    const p = await this.db.cmsPage.upsert({ where: { slug }, create: { slug, ...b }, update: b });
    await audit(this.db, a, 'cms.page_saved', 'CmsPage', p.id, { slug, isPublished: b.isPublished });
    return { data: p };
  }

}
