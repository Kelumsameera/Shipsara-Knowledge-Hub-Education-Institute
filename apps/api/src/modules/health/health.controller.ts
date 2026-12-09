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
}
