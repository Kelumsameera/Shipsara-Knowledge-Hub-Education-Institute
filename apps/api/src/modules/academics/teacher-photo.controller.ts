import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { diskStorage } from 'multer';
import { mkdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Response } from 'express';
import { Auth, AuthContext, Errors, PrismaService, Public, RequirePermissions, audit, randomToken } from '../../common/core';
import { persistFile, removeStoredFile, sendStored } from '../../common/stored';

const TMP = path.join(tmpdir(), 'skh-teacher-photos');
mkdirSync(TMP, { recursive: true });
type Upload = { path: string; mimetype: string; size: number };
const MIME: Record<string, string> = { '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg' };

/** Teacher profile photographs. Bytes live in the database (Render's disk is wiped on deploy). */
@ApiTags('classes')
@Controller()
export class TeacherPhotoController {
  constructor(private readonly db: PrismaService) {}

  @Post('teachers/:id/photo') @RequirePermissions('teachers.manage')
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({ destination: TMP, filename: (_req, file, cb) => cb(null, `${randomToken(18)}.${file.mimetype === 'image/png' ? 'png' : file.mimetype === 'image/webp' ? 'webp' : 'jpg'}`) }),
    limits: { fileSize: 3 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => cb(null, /^image\/(png|jpeg|webp)$/.test(file.mimetype)),
  }))
  async upload(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file?: Upload) {
    if (!file) throw Errors.badRequest('IMAGE_REQUIRED');
    const teacher = await this.db.teacher.findUnique({ where: { id }, select: { photoKey: true } });
    if (!teacher) { try { unlinkSync(file.path); } catch { /* gone */ } throw Errors.notFound(); }
    const key = `teacher-photos/${path.basename(file.path)}`;
    await persistFile(this.db, key, file);
    await this.db.teacher.update({ where: { id }, data: { photoKey: key } });
    await removeStoredFile(this.db, teacher.photoKey);
    await audit(this.db, a, 'teacher.photo_uploaded', 'Teacher', id, { mime: file.mimetype, size: file.size });
    return { data: { photoKey: key } };
  }

  @Delete('teachers/:id/photo') @HttpCode(204) @RequirePermissions('teachers.manage')
  async remove(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const teacher = await this.db.teacher.findUnique({ where: { id }, select: { photoKey: true } });
    if (!teacher) throw Errors.notFound();
    await this.db.teacher.update({ where: { id }, data: { photoKey: null } });
    await removeStoredFile(this.db, teacher.photoKey);
    await audit(this.db, a, 'teacher.photo_removed', 'Teacher', id, {});
  }

  /** Staff preview (any visibility). */
  @Get('teachers/:id/photo') @RequirePermissions('teachers.read')
  async staffPhoto(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) { await this.send(id, false, res); }

  /** Public: only for teachers the institute marked public. */
  @Public() @Get('public/teachers/:id/photo')
  async publicPhoto(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) { await this.send(id, true, res); }

  private async send(id: string, publicOnly: boolean, res: Response) {
    const t = await this.db.teacher.findUnique({ where: { id }, select: { photoKey: true, isPublic: true } });
    if (!t?.photoKey || (publicOnly && !t.isPublic)) throw Errors.notFound();
    const ext = path.extname(t.photoKey).toLowerCase();
    await sendStored(this.db, res, t.photoKey, `teacher${ext}`, MIME[ext] ?? 'image/jpeg', { inline: true, cache: publicOnly ? 'public, max-age=300' : 'private, no-store' });
  }
}
