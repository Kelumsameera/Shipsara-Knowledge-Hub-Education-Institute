import { resolveStorage, storageStatus } from '../../common/storage';
import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PrismaService, Public, Errors, RequirePermissions } from '../../common/core';

/** A heartbeat older than this means the worker is not running (it writes one every 30 s). */
const WORKER_STALE_MS = 2 * 60_000;

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private db: PrismaService) {}
  @Public() @Get('live') live() { return { status: 'ok' }; }
  @Public() @Get('ready') async ready() {
    try { await this.db.$queryRaw`SELECT 1`; return { status: 'ok', db: 'up' }; }
    catch { throw Errors.badRequest('DB_DOWN'); }
  }

  /** Background worker status from its persisted heartbeat plus live queue counts. Admin only; no payloads. */
  @Get('worker') @RequirePermissions('settings.manage')
  async worker() {
    const [row, pending, failing, processed24h, oldest] = await Promise.all([
      this.db.systemSetting.findUnique({ where: { key: 'worker.status' } }),
      this.db.outboxEvent.count({ where: { processedAt: null } }),
      this.db.outboxEvent.count({ where: { processedAt: null, lastError: { not: null } } }),
      this.db.outboxEvent.count({ where: { processedAt: { gte: new Date(Date.now() - 86_400_000) } } }),
      this.db.outboxEvent.findFirst({ where: { processedAt: null }, orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
    ]);
    const hb = (row?.value ?? null) as Record<string, unknown> | null;
    const at = hb?.heartbeatAt ? new Date(String(hb.heartbeatAt)).getTime() : 0;
    const status = !hb ? 'NEVER_STARTED' : Date.now() - at > WORKER_STALE_MS ? 'STALE' : 'RUNNING';
    return { data: { status, worker: hb, queue: { pending, failing, processed24h, oldestPendingAt: oldest?.createdAt ?? null } } };
  }

  /**
   * Admin-only system health. Every status is derived from a live check or a stored timestamp; nothing is
   * hard-coded. No secrets, recipients, message bodies or payloads are returned.
   */
  @Get('system') @RequirePermissions('settings.manage')
  async system() {
    const now = Date.now(); const day = new Date(now - 86_400_000);
    const t0 = Date.now(); let dbOk = true; let dbMs: number | null = null;
    try { await this.db.$queryRaw`SELECT 1`; dbMs = Date.now() - t0; } catch { dbOk = false; }
    if (!dbOk) return { data: { checkedAt: new Date().toISOString(), api: this.apiInfo(), database: { status: 'DOWN' } } };

    const [migration, worker, integrations, outboxPending, outboxFailing, outboxDead, oldest, byChannel, lastSent, lastFailed, futureSession, overdueSubs, zoomLast, zoomDev] = await Promise.all([
      this.db.$queryRaw<{ migration_name: string; finished_at: Date | null }[]>`SELECT migration_name, finished_at FROM "_prisma_migrations" WHERE finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1`.catch(() => []),
      this.db.systemSetting.findUnique({ where: { key: 'worker.status' } }),
      this.db.integrationConfig.findMany({ select: { kind: true, provider: true, isEnabled: true, isSandbox: true, updatedAt: true, secretsEnc: true } }),
      this.db.outboxEvent.count({ where: { processedAt: null } }),
      this.db.outboxEvent.count({ where: { processedAt: null, lastError: { not: null } } }),
      this.db.outboxEvent.count({ where: { processedAt: null, attempts: { gte: 10 } } }),
      this.db.outboxEvent.findFirst({ where: { processedAt: null }, orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
      this.db.notificationDelivery.groupBy({ by: ['channel', 'status'], where: { createdAt: { gte: day } }, _count: { _all: true } }),
      this.db.notificationDelivery.groupBy({ by: ['channel'], where: { status: { in: ['SENT', 'DELIVERED'] } }, _max: { sentAt: true } }),
      this.db.notificationDelivery.groupBy({ by: ['channel'], where: { status: 'FAILED' }, _max: { createdAt: true } }),
      this.db.classSession.findFirst({ where: { status: { not: 'CANCELLED' } }, orderBy: { startsAt: 'desc' }, select: { startsAt: true } }),
      this.db.subscription.count({ where: { status: 'ACTIVE', endsAt: { lt: new Date(now - 86_400_000) } } }),
      this.db.zoomMeeting.findFirst({ where: { isDev: false, lastSyncedAt: { not: null } }, orderBy: { lastSyncedAt: 'desc' }, select: { lastSyncedAt: true } }),
      this.db.zoomMeeting.count({ where: { isDev: true } }),
    ]);

    const hb = (worker?.value ?? null) as Record<string, any> | null;
    const hbAt = hb?.heartbeatAt ? new Date(String(hb.heartbeatAt)).getTime() : 0;
    const workerStatus = !hb ? 'NEVER_STARTED' : now - hbAt > WORKER_STALE_MS ? 'STALE' : 'RUNNING';
    const integ = (kind: string) => { const c = integrations.find((x) => x.kind === kind); return c ? { configured: !!c.secretsEnc, enabled: c.isEnabled, sandbox: c.isSandbox, provider: c.provider, updatedAt: c.updatedAt } : { configured: false, enabled: false, sandbox: true, provider: null, updatedAt: null }; };
    const counts = (ch: string) => Object.fromEntries(byChannel.filter((r) => r.channel === ch).map((r) => [r.status, r._count._all]));
    const lastOk = (ch: string) => lastSent.find((r) => r.channel === ch)?._max.sentAt ?? null;
    const lastBad = (ch: string) => lastFailed.find((r) => r.channel === ch)?._max.createdAt ?? null;
    const channel = (ch: 'EMAIL' | 'SMS', kind: string, envReady: boolean) => {
      const cfg = integ(kind); const c = counts(ch); const ok = lastOk(ch); const bad = lastBad(ch);
      const live = (cfg.enabled && cfg.configured && !cfg.sandbox) || envReady;
      const status = !live ? 'NOT_LIVE' : (c.FAILED ?? 0) > 0 && (!ok || (bad && bad > ok)) ? 'FAILING' : ok ? 'OK' : 'UNVERIFIED';
      return { status, ...cfg, envConfigured: envReady, last24h: c, lastSuccessAt: ok, lastFailureAt: bad };
    };
    const zoom = integ('ZOOM');
    const generatedUntil = futureSession?.startsAt ?? null;
    return { data: {
      checkedAt: new Date().toISOString(),
      api: this.apiInfo(),
      database: { status: 'UP', latencyMs: dbMs, latestMigration: migration[0]?.migration_name ?? null, migratedAt: migration[0]?.finished_at ?? null },
      worker: { status: workerStatus, version: hb?.version ?? null, startedAt: hb?.startedAt ?? null, heartbeatAt: hb?.heartbeatAt ?? null, lastPollAt: hb?.lastPollAt ?? null, lastJobAt: hb?.lastJobAt ?? null, lastSchedulerAt: hb?.lastSchedulerAt ?? null, processed: hb?.processed ?? 0, failed: hb?.failed ?? 0 },
      email: channel('EMAIL', 'SMTP', !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)),
      sms: channel('SMS', 'SMS', !!(process.env.NOTIFYLK_API_KEY && process.env.NOTIFYLK_USER_ID && process.env.SMS_PROVIDER && process.env.SMS_PROVIDER !== 'dev')),
      zoom: { status: !(zoom.enabled && zoom.configured) ? 'NOT_LIVE' : zoomLast ? 'OK' : 'UNVERIFIED', ...zoom, lastSyncAt: zoomLast?.lastSyncedAt ?? null, devMeetings: zoomDev, syncDisabled: process.env.ZOOM_SYNC_DISABLED === 'true' },
      queue: { status: outboxDead > 0 ? 'FAILING' : outboxPending > 0 && oldest && now - oldest.createdAt.getTime() > 10 * 60_000 ? 'BACKLOG' : 'OK', pending: outboxPending, retrying: outboxFailing, deadLettered: outboxDead, oldestPendingAt: oldest?.createdAt ?? null },
      objectStorage: await resolveStorage(this.db).then((r) => { const st = storageStatus(r); return { status: !st.configured ? 'NOT_CONFIGURED' : st.verified ? 'OK' : 'UNVERIFIED', ...st }; }).catch(() => ({ status: 'ERROR' })),
      jobs: {
        sessionGeneration: { status: !generatedUntil ? 'NO_SESSIONS' : generatedUntil.getTime() < now + 7 * 86_400_000 ? 'BEHIND' : 'OK', generatedUntil, lastRunAt: hb?.lastSchedulerAt ?? null },
        subscriptionExpiry: { status: overdueSubs > 0 ? 'BEHIND' : 'OK', overdueActive: overdueSubs, lastRunAt: hb?.lastSchedulerAt ?? null },
      },
    } };
  }

  private apiInfo() {
    return { status: 'UP', version: process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? 'dev', node: process.version, uptimeSec: Math.round(process.uptime()), environment: process.env.NODE_ENV ?? 'unset', hosted: process.env.RENDER === 'true' };
  }
}
