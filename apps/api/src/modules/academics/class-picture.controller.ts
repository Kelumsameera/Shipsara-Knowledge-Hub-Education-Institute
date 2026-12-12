import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { diskStorage } from 'multer';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Response } from 'express';
import { Auth, AuthContext, Errors, PrismaService, Public, RequirePermissions, audit, randomToken } from '../../common/core';
import { AccessService } from '../../common/access.service';
import { Upload, acceptUpload, discard } from '../../common/files';
import { persistFile, removeStoredFile, sendStored } from '../../common/stored';

const TMP = path.join(tmpdir(), 'skh-class-pictures');
mkdirSync(TMP, { recursive: true });
const EXT: Record<string, string> = { 'image/png': '.png', 'image/webp': '.webp', 'image/jpeg': '.jpg' };
const MIME: Record<string, string> = { '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg' };

/** Picture of a class card on the public website. Bytes live in the database (Render's disk is wiped on deploy). */
@ApiTags('classes')
@Controller()
export class ClassPictureController {
  constructor(private readonly db: PrismaService, private readonly access: AccessService) {}

  @Post('classes/:id/picture') @RequirePermissions('classes.manage')
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({ destination: TMP, filename: (_req, file, cb) => cb(null, `${randomToken(18)}${EXT[file.mimetype] ?? '.jpg'}`) }),
    limits: { fileSize: 3 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => cb(null, file.mimetype in EXT),
  }))
  async upload(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file?: Upload) {
    if (!file) throw Errors.badRequest('IMAGE_REQUIRED');
    try {
      const { branchId } = await this.access.assertClass(a, id, 'classes.manage');
      const key = acceptUpload(file, 'class-pictures');
      const { imageKey: old } = await this.db.class.findUniqueOrThrow({ where: { id }, select: { imageKey: true } });
      await persistFile(this.db, key, file);
      await this.db.class.update({ where: { id }, data: { imageKey: key } });
      await removeStoredFile(this.db, old);
      await audit(this.db, a, 'class.picture_uploaded', 'Class', id, { mime: file.mimetype, size: file.size }, branchId);
      return { data: { imageKey: key } };
    } finally { discard(file); }
  }

  @Delete('classes/:id/picture') @HttpCode(204) @RequirePermissions('classes.manage')
  async remove(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const { branchId } = await this.access.assertClass(a, id, 'classes.manage');
    const { imageKey } = await this.db.class.findUniqueOrThrow({ where: { id }, select: { imageKey: true } });
    if (!imageKey) return;
    await this.db.class.update({ where: { id }, data: { imageKey: null } });
    await removeStoredFile(this.db, imageKey);
    await audit(this.db, a, 'class.picture_removed', 'Class', id, {}, branchId);
  }

  /** Staff preview, also for classes the website does not show. */
  @Get('classes/:id/picture') @RequirePermissions('classes.read')
  async staffPicture(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    await this.access.assertClass(a, id, 'classes.read');
    await this.send(id, false, res);
  }

  /** Public: only for classes the website shows. Every upload gets a new `?k=`, so the answer may be cached for a day. */
  @Public() @Get('public/classes/:id/picture')
  async publicPicture(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) { await this.send(id, true, res); }

  private async send(id: string, publicOnly: boolean, res: Response) {
    const c = await this.db.class.findUnique({ where: { id }, select: { imageKey: true, isPublic: true, isActive: true } });
    if (!c?.imageKey || (publicOnly && !(c.isPublic && c.isActive))) throw Errors.notFound();
    const ext = path.extname(c.imageKey).toLowerCase();
    await sendStored(this.db, res, c.imageKey, `class${ext}`, MIME[ext] ?? 'image/jpeg', { inline: true, cache: publicOnly ? 'public, max-age=86400, s-maxage=86400' : 'private, no-store' });
  }
}
