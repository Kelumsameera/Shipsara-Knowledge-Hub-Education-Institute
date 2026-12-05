import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { paginationSchema } from '@skh/validation';
import { Auth, AuthContext, PrismaService, RequirePermissions, ZodPipe, Errors } from '../../common/core';

const CATEGORIES = ['ATTENDANCE', 'ACADEMIC', 'SCHEDULE', 'FINANCE', 'GENERAL'] as const;
const CHANNELS = ['EMAIL', 'SMS', 'PUSH', 'IN_APP'] as const;

@ApiTags('notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private db: PrismaService) {}

  @Get()
  async inbox(@Auth() a: AuthContext, @Query(new ZodPipe(paginationSchema.extend({ unread: z.coerce.boolean().optional() }))) q: { page: number; pageSize: number; unread?: boolean }) {
    const where = { userId: a.userId, ...(q.unread ? { readAt: null } : {}) };
    const [data, total, unread] = await Promise.all([
      this.db.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize, select: { id: true, event: true, category: true, title: true, body: true, data: true, readAt: true, createdAt: true } }),
      this.db.notification.count({ where }),
      this.db.notification.count({ where: { userId: a.userId, readAt: null } }),
    ]);
    return { data, meta: { page: q.page, pageSize: q.pageSize, total, unread } };
  }

  @Post(':id/read') @HttpCode(204)
  async read(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const r = await this.db.notification.updateMany({ where: { id, userId: a.userId, readAt: null }, data: { readAt: new Date() } });
    if (!r.count && !(await this.db.notification.count({ where: { id, userId: a.userId } }))) throw Errors.notFound();
  }

  @Post('read-all') @HttpCode(204)
  async readAll(@Auth() a: AuthContext) { await this.db.notification.updateMany({ where: { userId: a.userId, readAt: null }, data: { readAt: new Date() } }); }

  @Get('preferences')
  async prefs(@Auth() a: AuthContext) {
    const rows = await this.db.notificationPreference.findMany({ where: { userId: a.userId } });
    return { data: CATEGORIES.flatMap((category) => CHANNELS.map((channel) => ({ category, channel, enabled: rows.find((r) => r.category === category && r.channel === channel)?.enabled ?? true }))) };
  }

  @Put('preferences') @HttpCode(204)
  async setPrefs(@Auth() a: AuthContext, @Body(new ZodPipe(z.object({ items: z.array(z.object({ category: z.enum(CATEGORIES), channel: z.enum(CHANNELS), enabled: z.boolean() })).max(40) }))) b: { items: { category: string; channel: string; enabled: boolean }[] }) {
    await this.db.$transaction(b.items.map((i) => this.db.notificationPreference.upsert({
      where: { userId_category_channel: { userId: a.userId, category: i.category, channel: i.channel as never } },
      create: { userId: a.userId, category: i.category, channel: i.channel as never, enabled: i.enabled }, update: { enabled: i.enabled },
    })));
  }

  /** Mobile app registers its Expo push token. */
  @Post('devices') 
  async registerDevice(@Auth() a: AuthContext, @Body(new ZodPipe(z.object({ pushToken: z.string().regex(/^(ExponentPushToken|ExpoPushToken)\[.+\]$/), platform: z.enum(['ios', 'android', 'web']), name: z.string().max(80).optional() }))) b: { pushToken: string; platform: string; name?: string }) {
    await this.db.device.updateMany({ where: { pushToken: b.pushToken, NOT: { userId: a.userId } }, data: { pushToken: null } });
    const existing = await this.db.device.findFirst({ where: { userId: a.userId, pushToken: b.pushToken } });
    const d = existing
      ? await this.db.device.update({ where: { id: existing.id }, data: { lastSeenAt: new Date() } })
      : await this.db.device.create({ data: { userId: a.userId, pushToken: b.pushToken, platform: b.platform, name: b.name } });
    return { data: { id: d.id } };
  }

  /** Staff: delivery log with real statuses (DEV_LOGGED = not delivered externally). */
  @Get('deliveries') @RequirePermissions('notifications.send')
  async deliveries(@Query(new ZodPipe(paginationSchema.extend({ status: z.string().optional(), channel: z.string().optional() }))) q: { page: number; pageSize: number; status?: string; channel?: string }) {
    const where = { ...(q.status ? { status: q.status as never } : {}), ...(q.channel ? { channel: q.channel as never } : {}) };
    const [data, total] = await Promise.all([
      this.db.notificationDelivery.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize,
        select: { id: true, channel: true, target: true, status: true, provider: true, attempts: true, lastError: true, segments: true, sentAt: true, deliveredAt: true, createdAt: true, notification: { select: { event: true } } } }),
      this.db.notificationDelivery.count({ where }),
    ]);
    return { data, meta: { page: q.page, pageSize: q.pageSize, total } };
  }
}
