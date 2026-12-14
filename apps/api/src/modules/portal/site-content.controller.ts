import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import type { Prisma } from '@skh/database';
import type { Response } from 'express';
import { diskStorage } from 'multer';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { Auth, AuthContext, Errors, PrismaService, Public, RequirePermissions, ZodPipe, audit, randomToken } from '../../common/core';
import { Upload, acceptUpload, discard } from '../../common/files';
import { persistFile, removeStoredFile, sendStored } from '../../common/stored';

const TMP = path.join(tmpdir(), 'skh-site-images');
mkdirSync(TMP, { recursive: true });
const EXT: Record<string, string> = { 'image/png': '.png', 'image/webp': '.webp', 'image/jpeg': '.jpg' };
const MIME: Record<string, string> = { '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const picture = () => FileInterceptor('file', {
  storage: diskStorage({ destination: TMP, filename: (_req, file, cb) => cb(null, `${randomToken(18)}${EXT[file.mimetype] ?? '.jpg'}`) }),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, file.mimetype in EXT),
});

export interface GalleryItem { id: string; kind: 'PHOTO' | 'VIDEO'; imageKey: string | null; youtubeId: string | null; captionEn: string | null; captionSi: string | null }
export interface SiteEvent {
  id: string; titleEn: string; titleSi: string | null; textEn: string | null; textSi: string | null; placeEn: string | null; placeSi: string | null;
  startsOn: string; endsOn: string | null; startTime: string | null; imageKey: string | null; isPublished: boolean;
}
const GALLERY = 'site.gallery';
const EVENTS = 'site.events';
const MAX_GALLERY = 120;
const MAX_EVENTS = 200;

const text = (n: number) => z.string().trim().max(n).optional().nullable().transform((v) => v || null);
const captions = z.object({ captionEn: text(200), captionSi: text(200) });
const photoBody = captions.extend({ permission: z.literal('true') });
const YOUTUBE = /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})(?![\w-])/;
const videoBody = captions.extend({ url: z.string().trim().max(300).regex(YOUTUBE) });
const moveBody = captions.partial().extend({ move: z.enum(['UP', 'DOWN']).optional() });
/** A real calendar day: "2026-02-31" is refused instead of rolling over. */
const dayText = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => { const x = new Date(`${d}T00:00:00Z`); return !Number.isNaN(x.getTime()) && x.toISOString().startsWith(d); });
const eventBody = z.object({
  titleEn: z.string().trim().min(2).max(160), titleSi: text(160), textEn: text(4000), textSi: text(4000), placeEn: text(160), placeSi: text(160),
  startsOn: dayText, endsOn: dayText.optional().nullable().transform((v) => v || null),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional().nullable().transform((v) => v || null), isPublished: z.boolean(),
}).refine((e) => !e.endsOn || e.endsOn >= e.startsOn, { path: ['endsOn'] });

type Tx = Prisma.TransactionClient;

/**
 * Gallery and events of the public website. Both are short lists, so each is one SystemSetting row; pictures are in
 * StoredFile (Render's disk is wiped on deploy). Writers lock the row, so two editors never overwrite each other.
 */
@ApiTags('website')
@Controller()
export class SiteContentController {
  constructor(private readonly db: PrismaService) {}

  private async list<T>(key: string): Promise<T[]> {
    const row = await this.db.systemSetting.findUnique({ where: { key } });
    return ((row?.value as { items?: T[] } | null)?.items) ?? [];
  }
  private edit<T, R>(key: string, change: (items: T[], tx: Tx) => Promise<{ items: T[]; result: R }>): Promise<R> {
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`INSERT INTO "SystemSetting" ("key", "value", "updatedAt") VALUES (${key}, '{"items":[]}'::jsonb, now()) ON CONFLICT ("key") DO NOTHING`;
      const [row] = await tx.$queryRaw<{ value: { items?: T[] } }[]>`SELECT "value" FROM "SystemSetting" WHERE "key" = ${key} FOR UPDATE`;
      const { items, result } = await change(row?.value?.items ?? [], tx);
      await tx.systemSetting.update({ where: { key }, data: { value: { items } as unknown as Prisma.InputJsonValue } });
      return result;
    });
  }

  // ── Public ──────────────────────────────────────────────
  @Public() @Get('public/gallery')
  async gallery() { return { data: await this.list<GalleryItem>(GALLERY) }; }

  @Public() @Get('public/events')
  async events() {
    const items = (await this.list<SiteEvent>(EVENTS)).filter((e) => e.isPublished);
    return { data: items.map(({ isPublished: _hidden, ...e }) => e).sort((a, b) => a.startsOn.localeCompare(b.startsOn)) };
  }

  /** Every upload gets a new `?k=`, so the answer may be cached for a day. Drafts stay private. */
  @Public() @Get('public/site-image/:id')
  async image(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const photo = (await this.list<GalleryItem>(GALLERY)).find((g) => g.id === id);
    const event = photo ? null : (await this.list<SiteEvent>(EVENTS)).find((e) => e.id === id && e.isPublished);
    await this.send(res, photo?.imageKey ?? event?.imageKey, 'public, max-age=86400, s-maxage=86400');
  }
  private async send(res: Response, key: string | null | undefined, cache: string) {
    if (!key) throw Errors.notFound();
    const ext = path.extname(key).toLowerCase();
    await sendStored(this.db, res, key, `picture${ext}`, MIME[ext] ?? 'image/jpeg', { inline: true, cache });
  }

  // ── Gallery ─────────────────────────────────────────────
  @Post('admin/site/gallery/photo') @RequirePermissions('cms.manage') @UseInterceptors(picture())
  async addPhoto(@Auth() a: AuthContext, @Body(new ZodPipe(photoBody)) b: z.infer<typeof photoBody>, @UploadedFile() file?: Upload) {
    if (!file) throw Errors.badRequest('IMAGE_REQUIRED');
    try {
      const imageKey = acceptUpload(file, 'site-images');
      const item = await this.edit<GalleryItem, GalleryItem>(GALLERY, async (items, tx) => {
        if (items.length >= MAX_GALLERY) throw Errors.conflict('GALLERY_FULL');
        const added: GalleryItem = { id: randomUUID(), kind: 'PHOTO', imageKey, youtubeId: null, captionEn: b.captionEn, captionSi: b.captionSi };
        await persistFile(tx, imageKey, file);
        // The editor confirmed that the people shown agreed; the log keeps who confirmed it and when.
        await audit(tx, a, 'site.gallery_photo_added', 'SiteGallery', added.id, { mime: file.mimetype, size: file.size, permissionConfirmed: true });
        return { items: [added, ...items], result: added };
      });
      return { data: item };
    } finally { discard(file); }
  }

  @Post('admin/site/gallery/video') @RequirePermissions('cms.manage')
  async addVideo(@Auth() a: AuthContext, @Body(new ZodPipe(videoBody)) b: z.infer<typeof videoBody>) {
    return { data: await this.edit<GalleryItem, GalleryItem>(GALLERY, async (items, tx) => {
      if (items.length >= MAX_GALLERY) throw Errors.conflict('GALLERY_FULL');
      const added: GalleryItem = { id: randomUUID(), kind: 'VIDEO', imageKey: null, youtubeId: YOUTUBE.exec(b.url)![1]!, captionEn: b.captionEn, captionSi: b.captionSi };
      await audit(tx, a, 'site.gallery_video_added', 'SiteGallery', added.id, { youtubeId: added.youtubeId });
      return { items: [added, ...items], result: added };
    }) };
  }

  @Patch('admin/site/gallery/:id') @RequirePermissions('cms.manage')
  async editItem(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(moveBody)) b: z.infer<typeof moveBody>) {
    return { data: await this.edit<GalleryItem, GalleryItem>(GALLERY, async (items, tx) => {
      const at = items.findIndex((g) => g.id === id);
      if (at < 0) throw Errors.notFound();
      const item = { ...items[at]!, ...(b.captionEn !== undefined ? { captionEn: b.captionEn } : {}), ...(b.captionSi !== undefined ? { captionSi: b.captionSi } : {}) };
      const next = items.filter((g) => g.id !== id);
      next.splice(Math.max(0, b.move === 'UP' ? at - 1 : b.move === 'DOWN' ? at + 1 : at), 0, item);
      await audit(tx, a, 'site.gallery_edited', 'SiteGallery', id, b);
      return { items: next, result: item };
    }) };
  }

  @Delete('admin/site/gallery/:id') @HttpCode(204) @RequirePermissions('cms.manage')
  async removeItem(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.edit<GalleryItem, void>(GALLERY, async (items, tx) => {
      const item = items.find((g) => g.id === id);
      if (!item) throw Errors.notFound();
      await removeStoredFile(tx, item.imageKey);
      await audit(tx, a, 'site.gallery_removed', 'SiteGallery', id, { kind: item.kind });
      return { items: items.filter((g) => g.id !== id), result: undefined };
    });
  }

  // ── Events ──────────────────────────────────────────────
  @Get('admin/site/events') @RequirePermissions('cms.manage')
  async allEvents() { return { data: (await this.list<SiteEvent>(EVENTS)).sort((a, b) => b.startsOn.localeCompare(a.startsOn)) }; }

  @Post('admin/site/events') @RequirePermissions('cms.manage')
  async addEvent(@Auth() a: AuthContext, @Body(new ZodPipe(eventBody)) b: z.infer<typeof eventBody>) {
    return { data: await this.edit<SiteEvent, SiteEvent>(EVENTS, async (items, tx) => {
      if (items.length >= MAX_EVENTS) throw Errors.conflict('EVENTS_FULL');
      const added: SiteEvent = { id: randomUUID(), imageKey: null, ...b };
      await audit(tx, a, 'site.event_added', 'SiteEvent', added.id, { titleEn: b.titleEn, startsOn: b.startsOn, isPublished: b.isPublished });
      return { items: [...items, added], result: added };
    }) };
  }

  /** Change one event inside the lock; a missing event is 404. */
  private changeEvent(id: string, change: (e: SiteEvent, tx: Tx) => Promise<SiteEvent | null>) {
    return this.edit<SiteEvent, SiteEvent | null>(EVENTS, async (items, tx) => {
      const event = items.find((e) => e.id === id);
      if (!event) throw Errors.notFound();
      const next = await change(event, tx);
      return { items: items.flatMap((e) => (e.id !== id ? [e] : next ? [next] : [])), result: next };
    });
  }

  @Put('admin/site/events/:id') @RequirePermissions('cms.manage')
  async saveEvent(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(eventBody)) b: z.infer<typeof eventBody>) {
    return { data: await this.changeEvent(id, async (e, tx) => {
      await audit(tx, a, 'site.event_saved', 'SiteEvent', id, { titleEn: b.titleEn, startsOn: b.startsOn, isPublished: b.isPublished });
      return { ...e, ...b };
    }) };
  }

  @Delete('admin/site/events/:id') @HttpCode(204) @RequirePermissions('cms.manage')
  async removeEvent(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.changeEvent(id, async (e, tx) => {
      await removeStoredFile(tx, e.imageKey);
      await audit(tx, a, 'site.event_removed', 'SiteEvent', id, { titleEn: e.titleEn });
      return null;
    });
  }

  @Post('admin/site/events/:id/picture') @RequirePermissions('cms.manage') @UseInterceptors(picture())
  async eventPicture(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file?: Upload) {
    if (!file) throw Errors.badRequest('IMAGE_REQUIRED');
    try {
      const imageKey = acceptUpload(file, 'site-images');
      return { data: await this.changeEvent(id, async (e, tx) => {
        await persistFile(tx, imageKey, file);
        await removeStoredFile(tx, e.imageKey);
        await audit(tx, a, 'site.event_picture_uploaded', 'SiteEvent', id, { mime: file.mimetype, size: file.size });
        return { ...e, imageKey };
      }) };
    } finally { discard(file); }
  }

  /** Staff preview, also for an event the website does not show yet. */
  @Get('admin/site/events/:id/picture') @RequirePermissions('cms.manage')
  async previewPicture(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    await this.send(res, (await this.list<SiteEvent>(EVENTS)).find((e) => e.id === id)?.imageKey, 'private, no-store');
  }
}
