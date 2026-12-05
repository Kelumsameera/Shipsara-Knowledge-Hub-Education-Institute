import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PrismaService, Public, Errors } from '../../common/core';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private db: PrismaService) {}
  @Public() @Get('live') live() { return { status: 'ok' }; }
  @Public() @Get('ready') async ready() {
    try { await this.db.$queryRaw`SELECT 1`; return { status: 'ok', db: 'up' }; }
    catch { throw Errors.badRequest('DB_DOWN'); }
  }
}
