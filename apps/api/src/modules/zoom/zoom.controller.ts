import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { z } from 'zod';
import { Auth, AuthContext, Errors, PrismaService, Public, RequirePermissions, ZodPipe, audit, branchFilter } from '../../common/core';
import { AccessService } from '../../common/access.service';
import { INACTIVE, ZoomService } from './zoom.service';
import { recordingRefused } from './recording-access';
import { colomboDay } from '../attendance/attendance.service';
import { feeCutoff } from '../academics/timetable.logic';

const JOIN_EARLY_MIN = 15;

@ApiTags('online-classes')
@Controller()
export class ZoomController {
  constructor(private db: PrismaService, private zoom: ZoomService, private access: AccessService) {}

  // ── Provider webhook ────────────────────────────────────
  @Public() @Throttle({ default: { limit: 300, ttl: 60_000 } }) @Post('zoom/webhook') @HttpCode(200)
  async webhook(@Req() req: Request & { rawBody?: Buffer }, @Body() body: { event: string; payload: unknown }) {
    const secret = await this.zoom.verifyWebhook(req.rawBody, req.headers);
    return this.zoom.handleEvent(req.rawBody!, secret, body as never);
  }

  // ── Administration ──────────────────────────────────────
  @Get('zoom/health') @RequirePermissions('zoom.manage')
  async health() { return { data: await this.zoom.health() }; }

  @Post('zoom/reconcile') @HttpCode(200) @RequirePermissions('schedules.manage')
  async reconcile(@Auth() a: AuthContext) { const r = await this.zoom.reconcile(); await audit(this.db, a, 'zoom.reconciled', 'ZoomMeeting', undefined, r); return { data: r }; }

  @Get('zoom/meetings') @RequirePermissions('zoom.manage')
  async meetings(@Auth() a: AuthContext, @Query(new ZodPipe(z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() }))) q: { from?: Date; to?: Date }) {
    const from = q.from ?? colomboDay(new Date()).from, to = q.to ?? new Date(from.getTime() + 14 * 86_400_000);
    const teacherOnly = a.role === 'TEACHER' || a.role === 'ASSISTANT_TEACHER' ? { teachers: { some: { teacherId: a.teacherId ?? '-' } } } : {};
    const rows = await this.db.classSession.findMany({
      where: { startsAt: { gte: from, lt: to }, class: { mode: { in: ['ONLINE', 'HYBRID'] }, ...branchFilter(a), ...teacherOnly } },
      select: { id: true, startsAt: true, endsAt: true, status: true, class: { select: { id: true, nameEn: true, nameSi: true, mode: true } }, zoomMeeting: { select: { id: true, status: true, isDev: true, isManualLink: true, joinUrl: true, recordingUrl: true, lastSyncedAt: true, _count: { select: { attendance: true } } } } },
      orderBy: { startsAt: 'asc' }, take: 500,
    });
    return { data: rows };
  }

  /** Manual fallback link (e.g. Google Meet or a teacher's own Zoom) when automatic creation is not possible. */
  @Put('sessions/:id/meeting')
  async manual(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ joinUrl: z.string().url().max(500).refine((u) => u.startsWith('https://'), 'https only'), passcode: z.string().max(40).optional().nullable() }))) b: { joinUrl: string; passcode?: string | null }) {
    const s = await this.db.classSession.findUnique({ where: { id }, select: { classId: true, zoomMeeting: true } });
    if (!s) throw Errors.notFound();
    await this.access.assertClass(a, s.classId, 'zoom.manage');
    const m = await this.db.zoomMeeting.upsert({ where: { sessionId: id }, create: { sessionId: id, joinUrl: b.joinUrl, passcode: b.passcode ?? null, isManualLink: true }, update: { joinUrl: b.joinUrl, passcode: b.passcode ?? null, isManualLink: true, isDev: false, externalId: null, startUrlEnc: null, status: 'SCHEDULED' } });
    await audit(this.db, a, 'meeting.manual_link_set', 'ClassSession', id, { replacedAutomatic: !!s.zoomMeeting && !s.zoomMeeting.isManualLink });
    return { data: { id: m.id, isManualLink: true } };
  }

  @Delete('sessions/:id/meeting') @HttpCode(204)
  async clearManual(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const s = await this.db.classSession.findUnique({ where: { id }, select: { classId: true, zoomMeeting: true } });
    if (!s?.zoomMeeting) throw Errors.notFound();
    await this.access.assertClass(a, s.classId, 'zoom.manage');
    if (!s.zoomMeeting.isManualLink) throw Errors.conflict('NOT_MANUAL');
    const meetingId = s.zoomMeeting.id;
    await this.db.$transaction(async (tx) => {
      // Deleting the meeting also deletes who joined and the recording link, so a used meeting stays (PUT can still replace its link).
      // The row lock makes a student who is joining right now wait, so their record is never lost.
      await tx.$queryRaw`SELECT id FROM "ZoomMeeting" WHERE id = ${meetingId} FOR UPDATE`;
      const gone = await tx.zoomMeeting.deleteMany({ where: { id: meetingId, recordingUrl: null, attendance: { none: {} } } });
      if (!gone.count) throw Errors.conflict('MEETING_HAS_ATTENDANCE');
      await audit(tx, a, 'meeting.manual_link_removed', 'ClassSession', id);
    }); // next reconcile recreates an automatic meeting
  }

  /** Host link: only the assigned teacher (or Zoom managers in scope). Never returned to students. */
  @Get('sessions/:id/host')
  async host(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const s = await this.db.classSession.findUnique({ where: { id }, select: { classId: true, status: true, substituteTeacherId: true, zoomMeeting: { select: { id: true, isDev: true } } } });
    if (!s?.zoomMeeting) throw Errors.notFound();
    const isSub = !!a.teacherId && s.substituteTeacherId === a.teacherId;
    if (!isSub) await this.access.assertClass(a, s.classId, 'zoom.manage');
    if ((INACTIVE as readonly string[]).includes(s.status)) throw Errors.conflict('SESSION_NOT_ACTIVE');
    const url = await this.zoom.hostUrl(s.zoomMeeting.id);
    await audit(this.db, a, 'meeting.host_link_issued', 'ClassSession', id);
    return { data: { startUrl: url, isDev: s.zoomMeeting.isDev } };
  }

  /** Why a student may or may not join; shared by the dashboard list and the join endpoint. */
  private async joinCheck(studentId: string, session: { id: string; classId: string; startsAt: Date; endsAt: Date; status: string }) {
    const now = Date.now();
    if ((INACTIVE as readonly string[]).includes(session.status)) return 'CANCELLED';
    const en = await this.db.enrollment.findFirst({ where: { studentId, classId: session.classId, status: 'ACTIVE' }, select: { id: true } });
    if (!en) return 'NOT_ENROLLED';
    // Fees more than 30 days overdue for this class block private links, as the published terms say (front office can resolve and the link appears).
    const overdue = await this.db.invoice.count({ where: { studentId, status: { in: ['ISSUED', 'PARTIALLY_PAID'] }, periodKey: { startsWith: `CLASS:${session.classId}:` }, dueDate: { lt: feeCutoff(new Date()) } } });
    if (overdue) return 'FEES_OVERDUE';
    if (now < session.startsAt.getTime() - JOIN_EARLY_MIN * 60_000) return 'TOO_EARLY';
    if (now > session.endsAt.getTime()) return 'ENDED';
    return null;
  }

  @Get('sessions/:id/join')
  async join(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    if (a.role !== 'STUDENT' || !a.studentId) throw Errors.forbidden('STUDENTS_ONLY');
    const s = await this.db.classSession.findUnique({ where: { id }, include: { zoomMeeting: true } });
    if (!s || !s.zoomMeeting) throw Errors.notFound();
    const why = await this.joinCheck(a.studentId, s);
    if (why) throw Errors.forbidden(why);
    // Record the click; Zoom webhooks (when configured) add actual join/leave times.
    await this.db.onlineAttendance.create({ data: { meetingId: s.zoomMeeting.id, studentId: a.studentId, joinedAt: new Date(), source: 'JOIN_LINK' } });
    return { data: { joinUrl: s.zoomMeeting.joinUrl, passcode: s.zoomMeeting.passcode, isDev: s.zoomMeeting.isDev, isManualLink: s.zoomMeeting.isManualLink } };
  }

  /** Student/parent dashboard: today, upcoming and missed online classes. Join links are never included here. */
  @Get('me/online-classes')
  async mine(@Auth() a: AuthContext, @Query('studentId') studentId?: string) {
    const sid = a.role === 'STUDENT' ? a.studentId : studentId;
    if (!sid) throw Errors.badRequest('STUDENT_REQUIRED');
    await this.access.assertStudent(a, sid, 'view');
    const { from } = colomboDay(new Date());
    const rows = await this.db.classSession.findMany({
      where: { startsAt: { gte: new Date(from.getTime() - 30 * 86_400_000), lt: new Date(from.getTime() + 14 * 86_400_000) }, class: { mode: { in: ['ONLINE', 'HYBRID'] }, enrollments: { some: { studentId: sid, status: 'ACTIVE' } } } },
      select: { id: true, classId: true, startsAt: true, endsAt: true, status: true, class: { select: { nameEn: true, nameSi: true, mode: true, subject: { select: { nameEn: true, nameSi: true } }, teachers: { orderBy: { isPrimary: 'desc' }, take: 1, select: { teacher: { select: { fullName: true, fullNameSi: true } } } } } }, zoomMeeting: { select: { id: true, status: true, isDev: true, recordingUrl: true, attendance: { where: { studentId: sid }, select: { id: true }, take: 1 } } }, attendanceSummaries: { where: { studentId: sid }, select: { status: true } } },
      orderBy: { startsAt: 'asc' },
    });
    const now = Date.now();
    const out = await Promise.all(rows.map(async (s) => {
      const attended = !!s.zoomMeeting?.attendance.length || s.attendanceSummaries.some((x) => x.status !== 'ABSENT');
      const blocked = s.zoomMeeting ? await this.joinCheck(sid, s) : 'NO_MEETING';
      return {
        id: s.id, startsAt: s.startsAt, endsAt: s.endsAt, status: s.status, class: { nameEn: s.class.nameEn, nameSi: s.class.nameSi, mode: s.class.mode }, subject: s.class.subject, teacher: s.class.teachers[0]?.teacher ?? null,
        meetingStatus: s.zoomMeeting?.status ?? null, isDev: s.zoomMeeting?.isDev ?? false, canJoin: a.role === 'STUDENT' && !blocked, blockedReason: blocked,
        missed: s.endsAt.getTime() < now && !attended && !['CANCELLED', 'RESCHEDULED'].includes(s.status), hasRecording: !!s.zoomMeeting?.recordingUrl,
      };
    }));
    const todayEnd = from.getTime() + 86_400_000;
    return { data: { today: out.filter((s) => s.startsAt.getTime() >= from.getTime() && s.startsAt.getTime() < todayEnd), upcoming: out.filter((s) => s.startsAt.getTime() >= todayEnd), missed: out.filter((s) => s.missed).reverse() } };
  }

  /** Recording links for enrolled students only (when the institute enabled recording with consent). */
  @Get('sessions/:id/recording')
  async recording(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const s = await this.db.classSession.findUnique({ where: { id }, select: { classId: true, endsAt: true, zoomMeeting: { select: { recordingUrl: true, recordingPasscode: true } } } });
    if (!s?.zoomMeeting?.recordingUrl) throw Errors.notFound();
    if (a.role === 'STUDENT') {
      const en = await this.db.enrollment.count({ where: { studentId: a.studentId ?? '-', classId: s.classId, status: 'ACTIVE' } });
      if (!en) throw Errors.forbidden();
    } else await this.access.assertClass(a, s.classId, 'classes.read');
    if (await recordingRefused(this.db, s.classId, s.endsAt)) throw Errors.conflict('RECORDING_CONSENT_REFUSED');
    return { data: { url: s.zoomMeeting.recordingUrl, passcode: s.zoomMeeting.recordingPasscode } };
  }

  @Get('sessions/:id/online-attendance')
  async onlineAttendance(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const s = await this.db.classSession.findUnique({ where: { id }, select: { classId: true, zoomMeeting: { select: { id: true } } } });
    if (!s) throw Errors.notFound();
    await this.access.assertClass(a, s.classId, 'attendance.read');
    if (!s.zoomMeeting) return { data: [] };
    const rows = await this.db.onlineAttendance.findMany({ where: { meetingId: s.zoomMeeting.id }, orderBy: { joinedAt: 'asc' } });
    const students = await this.db.student.findMany({ where: { id: { in: rows.map((r) => r.studentId).filter(Boolean) as string[] } }, select: { id: true, studentNo: true, fullNameEn: true } });
    const m = new Map(students.map((x) => [x.id, x]));
    return { data: rows.map((r) => ({ ...r, student: r.studentId ? m.get(r.studentId) ?? null : null })) };
  }
}
