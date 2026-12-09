import { Controller, Get, HttpCode, Logger, OnModuleDestroy, OnModuleInit, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Auth, AuthContext, PrismaService, RequirePermissions, audit } from '../../common/core';
import { resolveStorage, storageStatus, storageUsage, sweepStorage } from '../../common/storage';

/** Object storage health, usage and housekeeping (Admin → Integrations → Object storage). */
@ApiTags('admin')
@Controller('admin/storage')
export class StorageController implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  private log = new Logger('Storage');
  constructor(private db: PrismaService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    // Hourly while the API is running; safe to repeat (only provably unused objects are removed).
    this.timer = setInterval(() => { void this.sweep().catch((e) => this.log.warn(`sweep failed: ${(e as Error).name}`)); }, 3600_000);
    this.timer.unref();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  private async sweep() {
    const r = await resolveStorage(this.db);
    if (!r.verified) return null;
    return sweepStorage(this.db, r);
  }

  @Get() @RequirePermissions('integrations.manage')
  async status(@Query('fresh') fresh?: string) {
    const r = await resolveStorage(this.db);
    let usage = null; let usageError: string | null = null;
    if (r.store) try { usage = await storageUsage(r, fresh === '1'); } catch (e) { usageError = (e as Error).name || 'STORAGE_ERROR'; }
    const [videos, uploading, local] = await Promise.all([
      this.db.videoAsset.count({ where: { status: 'READY', storage: 's3' } }),
      this.db.videoAsset.count({ where: { status: 'UPLOADING' } }),
      this.db.videoAsset.count({ where: { storage: 'local' } }),
    ]);
    return { data: { ...storageStatus(r), uploadsEnabled: r.verified, usage, usageError, maxVideoBytes: Number(process.env.MAX_VIDEO_BYTES ?? 2 * 1024 ** 3), db: { videos, uploading, localVideos: local } } };
  }

  @Post('cleanup') @HttpCode(200) @RequirePermissions('integrations.manage')
  async cleanup(@Auth() a: AuthContext) {
    const out = await this.sweep();
    await audit(this.db, a, 'storage.cleanup', 'IntegrationConfig', 'STORAGE', out ?? { skipped: 'NOT_VERIFIED' });
    return { data: out ?? { skipped: 'NOT_VERIFIED' } };
  }
}
