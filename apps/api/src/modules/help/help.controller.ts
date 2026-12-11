import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Prisma } from '@skh/database';
import { HELP_CONTEXTS, HELP_SLUG_RE, MANUALS, canDownloadManual, canViewHelp, renderMarkdown } from '@skh/config';
import type { Response } from 'express';
import { existsSync, statSync, createReadStream } from 'fs';
import { join, resolve } from 'path';
import { z } from 'zod';
import { Auth, AuthContext, Errors, PrismaService, Public, RequirePermissions, ZodPipe, audit } from '../../common/core';

const slug = z.string().min(2).max(80).regex(HELP_SLUG_RE);
const strList = (max: number) => z.array(z.string().trim().min(1).max(80)).max(max);
const articleBody = z.object({
  slug,
  categoryId: z.string().uuid().nullable(),
  kind: z.enum(['ARTICLE', 'FAQ', 'RELEASE_NOTE']),
  visibility: z.enum(['PUBLIC', 'SIGNED_IN', 'RESTRICTED']),
  roles: strList(20),
  permissions: strList(40),
  titleEn: z.string().trim().min(2).max(160),
  titleSi: z.string().trim().min(2).max(160),
  summaryEn: z.string().trim().max(400).nullable(),
  summarySi: z.string().trim().max(400).nullable(),
  bodyEn: z.string().max(100_000),
  bodySi: z.string().max(100_000),
  tags: strList(20),
  keywords: strList(40),
  contextKeys: z.array(z.enum(Object.keys(HELP_CONTEXTS) as [string, ...string[]])).max(10),
  related: z.array(slug).max(12),
  sortOrder: z.number().int().min(0).max(100_000),
  note: z.string().trim().max(200).optional(),
}).strict();
type ArticleBody = z.infer<typeof articleBody>;
const categoryBody = z.object({
  slug,
  titleEn: z.string().trim().min(2).max(120),
  titleSi: z.string().trim().min(2).max(120),
  descEn: z.string().trim().max(300).nullable(),
  descSi: z.string().trim().max(300).nullable(),
  icon: z.string().trim().max(40).nullable(),
  sortOrder: z.number().int().min(0).max(100_000),
}).strict();
const statusBody = z.object({ status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']) }).strict();
const onboardingBody = z.object({ status: z.enum(['ACTIVE', 'COMPLETED', 'SKIPPED', 'DISMISSED']), step: z.number().int().min(0).max(50) }).strict();

const EDITABLE = ['slug', 'categoryId', 'kind', 'visibility', 'roles', 'permissions', 'titleEn', 'titleSi', 'summaryEn', 'summarySi',
  'bodyEn', 'bodySi', 'tags', 'keywords', 'contextKeys', 'related', 'sortOrder'] as const;
const snapshot = (a: Record<string, unknown>) => Object.fromEntries(EDITABLE.map((k) => [k, a[k] ?? null]));
const listSelect = {
  id: true, slug: true, kind: true, titleEn: true, titleSi: true, summaryEn: true, summarySi: true, tags: true,
  sortOrder: true, updatedAt: true, publishedAt: true, category: { select: { slug: true, titleEn: true, titleSi: true } },
} as const;

/** Where the generated manuals live. Only files whose name matches the catalogue are ever served. */
function manualsDir(): string | null {
  const c = [process.env.HELP_MANUALS_DIR, join(process.cwd(), 'docs/manuals/files'), join(process.cwd(), '../../docs/manuals/files'), resolve(__dirname, '../../../../../docs/manuals/files'), resolve(__dirname, '../../../../../../docs/manuals/files')];
  for (const d of c) if (d && existsSync(d)) return d;
  return null;
}
const MANUAL_FILE = /^([a-z-]+)\.(en|si)\.(pdf|docx|md)$/;
const MIME: Record<string, string> = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', md: 'text/markdown; charset=utf-8' };

/**
 * Help Center. Public endpoints accept an optional session: visibility is decided here, never in the browser.
 * Anything not visible answers 404 (not 403) so drafts and restricted slugs cannot be discovered.
 */
@ApiTags('help')
@Controller()
export class HelpController {
  constructor(private db: PrismaService) {}

  private viewer(a?: AuthContext) {
    return { authenticated: !!a, role: a?.role ?? null, permissions: a?.permissions ?? [] };
  }
  private visibleWhere(a?: AuthContext): Prisma.HelpArticleWhereInput {
    const or: Prisma.HelpArticleWhereInput[] = [{ visibility: 'PUBLIC' }];
    if (a) {
      const roles = a.role === 'ASSISTANT_TEACHER' ? ['ASSISTANT_TEACHER', 'TEACHER'] : [a.role];
      or.push({ visibility: 'SIGNED_IN' }, { visibility: 'RESTRICTED', OR: [{ roles: { hasSome: roles } }, { permissions: { hasSome: a.permissions } }] });
    }
    return { status: 'PUBLISHED', OR: or };
  }

  @Public() @Get('help/categories')
  async categories(@Auth() a?: AuthContext) {
    const counts = await this.db.helpArticle.groupBy({ by: ['categoryId'], where: { ...this.visibleWhere(a), kind: 'ARTICLE' }, _count: true });
    const ids = counts.map((c) => c.categoryId).filter((x): x is string => !!x);
    const cats = await this.db.helpCategory.findMany({ where: { id: { in: ids } }, orderBy: [{ sortOrder: 'asc' }, { slug: 'asc' }] });
    return { data: cats.map((c) => ({ slug: c.slug, titleEn: c.titleEn, titleSi: c.titleSi, descEn: c.descEn, descSi: c.descSi, icon: c.icon, count: counts.find((x) => x.categoryId === c.id)?._count ?? 0 })) };
  }

  @Public() @Get('help/articles')
  async list(@Auth() a: AuthContext | undefined, @Query('q') rawQ = '', @Query('category') category?: string, @Query('kind') kind?: string) {
    const q = rawQ.trim().slice(0, 80);
    const where: Prisma.HelpArticleWhereInput = { AND: [this.visibleWhere(a)] };
    const and = where.AND as Prisma.HelpArticleWhereInput[];
    if (category) and.push({ category: { slug: category } });
    if (kind === 'ARTICLE' || kind === 'FAQ' || kind === 'RELEASE_NOTE') and.push({ kind });
    if (q.length >= 2) {
      const ci = { contains: q, mode: 'insensitive' as const };
      const lower = q.toLowerCase();
      and.push({ OR: [{ titleEn: ci }, { titleSi: ci }, { summaryEn: ci }, { summarySi: ci }, { bodyEn: ci }, { bodySi: ci }, { keywords: { has: lower } }, { tags: { has: lower } }] });
    }
    const rows = await this.db.helpArticle.findMany({ where, select: { ...listSelect, keywords: true, status: true, visibility: true, roles: true, permissions: true }, orderBy: [{ sortOrder: 'asc' }, { titleEn: 'asc' }], take: 200 });
    const v = this.viewer(a);
    const lower = q.toLowerCase();
    const score = (r: (typeof rows)[number]) => !lower ? 0 : (r.titleEn.toLowerCase().includes(lower) || r.titleSi.toLowerCase().includes(lower) ? 0 : r.keywords.includes(lower) ? 1 : 2);
    const data = rows.filter((r) => canViewHelp(r, v)).sort((x, y) => score(x) - score(y))
      .map(({ keywords: _k, status: _s, visibility: _v, roles: _r, permissions: _p, ...r }) => r);
    return { data };
  }

  @Public() @Get('help/articles/:slug')
  async one(@Auth() a: AuthContext | undefined, @Param('slug') s: string) {
    if (!HELP_SLUG_RE.test(s)) throw Errors.notFound();
    const r = await this.db.helpArticle.findFirst({ where: { AND: [{ slug: s }, this.visibleWhere(a)] }, include: { category: { select: { slug: true, titleEn: true, titleSi: true } } } });
    if (!r || !canViewHelp(r, this.viewer(a))) throw Errors.notFound();
    const related = r.related.length ? await this.db.helpArticle.findMany({ where: { AND: [{ slug: { in: r.related } }, this.visibleWhere(a)] }, select: listSelect }) : [];
    return {
      data: {
        slug: r.slug, kind: r.kind, category: r.category, titleEn: r.titleEn, titleSi: r.titleSi, summaryEn: r.summaryEn, summarySi: r.summarySi,
        tags: r.tags, updatedAt: r.updatedAt, publishedAt: r.publishedAt, version: r.version,
        htmlEn: renderMarkdown(r.bodyEn, { imageBase: '/help-media' }), htmlSi: renderMarkdown(r.bodySi, { imageBase: '/help-media' }),
        related,
      },
    };
  }

  /** Resolve a contextual (?) icon to an article this user can read; 404 when there is none. */
  @Public() @Get('help/context/:key')
  async context(@Auth() a: AuthContext | undefined, @Param('key') key: string) {
    if (!(key in HELP_CONTEXTS)) throw Errors.notFound();
    const r = await this.db.helpArticle.findFirst({ where: { AND: [this.visibleWhere(a), { OR: [{ contextKeys: { has: key } }, { slug: HELP_CONTEXTS[key as keyof typeof HELP_CONTEXTS] }] }] }, select: { slug: true, titleEn: true, titleSi: true, summaryEn: true, summarySi: true, status: true, visibility: true, roles: true, permissions: true } });
    if (!r || !canViewHelp(r, this.viewer(a))) throw Errors.notFound();
    return { data: { slug: r.slug, titleEn: r.titleEn, titleSi: r.titleSi, summaryEn: r.summaryEn, summarySi: r.summarySi } };
  }

  @Public() @Get('help/downloads')
  downloads(@Auth() a?: AuthContext) {
    const dir = manualsDir();
    const v = this.viewer(a);
    const data = MANUALS.filter((m) => canDownloadManual(m.key, v)).map((m) => ({
      key: m.key, titleEn: m.titleEn, titleSi: m.titleSi, restricted: m.roles.length > 0,
      files: dir ? (['en', 'si'] as const).flatMap((l) => (['pdf', 'docx', 'md'] as const).map((f) => `${m.key}.${l}.${f}`))
        .filter((f) => existsSync(join(dir, f))).map((f) => ({ name: f, bytes: statSync(join(dir, f)).size })) : [],
    }));
    return { data };
  }

  @Public() @Get('help/downloads/:file')
  download(@Auth() a: AuthContext | undefined, @Param('file') file: string, @Res() res: Response) {
    const m = MANUAL_FILE.exec(file);
    if (!m || !MANUALS.some((x) => x.key === m[1])) throw Errors.notFound();
    if (!canDownloadManual(m[1]!, this.viewer(a))) {
      if (!a) throw Errors.unauthorized();
      throw Errors.notFound();
    }
    const dir = manualsDir();
    const path = dir && join(dir, file);
    if (!path || !existsSync(path)) throw Errors.notFound('MANUAL_NOT_BUILT');
    res.setHeader('content-type', MIME[m[3]!]!);
    res.setHeader('content-disposition', `attachment; filename="sipsara-${file}"`);
    res.setHeader('cache-control', MANUALS.find((x) => x.key === m[1])!.roles.length ? 'private, no-store' : 'public, max-age=3600');
    res.setHeader('x-content-type-options', 'nosniff');
    createReadStream(path).pipe(res);
  }

  // ── Onboarding (per user, per role). Only OnboardingState rows are ever written. ──
  @Get('me/onboarding')
  async onboarding(@Auth() a: AuthContext) {
    const s = await this.db.onboardingState.findUnique({ where: { userId_role: { userId: a.userId, role: a.role } } });
    return { data: { role: a.role, status: s?.status ?? 'NEW', step: s?.step ?? 0 } };
  }
  @Put('me/onboarding')
  async setOnboarding(@Auth() a: AuthContext, @Body(new ZodPipe(onboardingBody)) b: z.infer<typeof onboardingBody>) {
    const s = await this.db.onboardingState.upsert({ where: { userId_role: { userId: a.userId, role: a.role } }, create: { userId: a.userId, role: a.role, ...b }, update: b });
    return { data: { role: s.role, status: s.status, step: s.step } };
  }

  // ── Administration (docs.manage) ──
  @Get('admin/help/articles') @RequirePermissions('docs.manage')
  async adminList(@Query('status') status?: string) {
    const where: Prisma.HelpArticleWhereInput = status === 'DRAFT' || status === 'PUBLISHED' || status === 'ARCHIVED' ? { status } : {};
    const data = await this.db.helpArticle.findMany({ where, select: { ...listSelect, status: true, visibility: true, roles: true, version: true }, orderBy: [{ sortOrder: 'asc' }, { slug: 'asc' }] });
    return { data };
  }
  @Get('admin/help/articles/:id') @RequirePermissions('docs.manage')
  async adminOne(@Param('id', ParseUUIDPipe) id: string) {
    const r = await this.db.helpArticle.findUnique({ where: { id }, include: { revisions: { orderBy: { version: 'desc' }, take: 50, select: { id: true, version: true, note: true, authorId: true, createdAt: true } } } });
    if (!r) throw Errors.notFound();
    return { data: r };
  }
  /** Sanitised preview of unsaved Markdown, so editors see exactly what readers will get. */
  @Post('admin/help/preview') @HttpCode(200) @RequirePermissions('docs.manage')
  preview(@Body(new ZodPipe(z.object({ body: z.string().max(100_000) }).strict())) b: { body: string }) {
    return { data: renderMarkdown(b.body, { imageBase: '/help-media' }) };
  }
  @Post('admin/help/articles') @RequirePermissions('docs.manage')
  async create(@Auth() a: AuthContext, @Body(new ZodPipe(articleBody)) b: ArticleBody) {
    const { note, ...data } = b;
    try {
      const r = await this.db.$transaction(async (tx) => {
        const art = await tx.helpArticle.create({ data: { ...data, status: 'DRAFT', createdById: a.userId, updatedById: a.userId } });
        await tx.helpArticleRevision.create({ data: { articleId: art.id, version: 1, snapshot: snapshot(art) as Prisma.InputJsonValue, note: note ?? 'Created', authorId: a.userId } });
        await audit(tx, a, 'help.article_created', 'HelpArticle', art.id, { slug: art.slug, visibility: art.visibility });
        return art;
      });
      return { data: r };
    } catch (e) { throw this.uniq(e); }
  }
  @Put('admin/help/articles/:id') @RequirePermissions('docs.manage')
  async update(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(articleBody)) b: ArticleBody) {
    const { note, ...data } = b;
    try {
      const r = await this.db.$transaction(async (tx) => {
        const cur = await tx.helpArticle.findUnique({ where: { id } });
        if (!cur) throw Errors.notFound();
        const art = await tx.helpArticle.update({ where: { id }, data: { ...data, version: cur.version + 1, updatedById: a.userId } });
        await tx.helpArticleRevision.create({ data: { articleId: id, version: art.version, snapshot: snapshot(art) as Prisma.InputJsonValue, note: note ?? null, authorId: a.userId } });
        const changed = EDITABLE.filter((k) => JSON.stringify(cur[k]) !== JSON.stringify(art[k]));
        await audit(tx, a, 'help.article_updated', 'HelpArticle', id, { slug: art.slug, version: art.version, changed });
        return art;
      });
      return { data: r };
    } catch (e) { throw this.uniq(e); }
  }
  @Post('admin/help/articles/:id/status') @HttpCode(200) @RequirePermissions('docs.manage')
  async setStatus(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(statusBody)) b: z.infer<typeof statusBody>) {
    const cur = await this.db.helpArticle.findUnique({ where: { id } });
    if (!cur) throw Errors.notFound();
    if (b.status === 'PUBLISHED' && (!cur.bodyEn.trim() || !cur.bodySi.trim())) throw Errors.badRequest('HELP_TRANSLATION_MISSING');
    const r = await this.db.$transaction(async (tx) => {
      const art = await tx.helpArticle.update({ where: { id }, data: { status: b.status, publishedAt: b.status === 'PUBLISHED' ? (cur.publishedAt ?? new Date()) : cur.publishedAt, updatedById: a.userId } });
      await audit(tx, a, `help.article_${b.status.toLowerCase()}`, 'HelpArticle', id, { slug: art.slug, from: cur.status, to: b.status });
      return art;
    });
    return { data: r };
  }
  @Post('admin/help/articles/:id/restore/:revId') @HttpCode(200) @RequirePermissions('docs.manage')
  async restore(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Param('revId', ParseUUIDPipe) revId: string) {
    try {
      const r = await this.db.$transaction(async (tx) => {
        const [cur, rev] = await Promise.all([tx.helpArticle.findUnique({ where: { id } }), tx.helpArticleRevision.findFirst({ where: { id: revId, articleId: id } })]);
        if (!cur || !rev) throw Errors.notFound();
        const snap = articleBody.omit({ note: true }).parse(rev.snapshot);
        const art = await tx.helpArticle.update({ where: { id }, data: { ...snap, version: cur.version + 1, updatedById: a.userId } });
        await tx.helpArticleRevision.create({ data: { articleId: id, version: art.version, snapshot: snapshot(art) as Prisma.InputJsonValue, note: `Restored version ${rev.version}`, authorId: a.userId } });
        await audit(tx, a, 'help.article_restored', 'HelpArticle', id, { slug: art.slug, fromVersion: rev.version, version: art.version });
        return art;
      });
      return { data: r };
    } catch (e) { throw this.uniq(e); }
  }
  @Get('admin/help/categories') @RequirePermissions('docs.manage')
  async adminCategories() {
    return { data: await this.db.helpCategory.findMany({ orderBy: [{ sortOrder: 'asc' }, { slug: 'asc' }], include: { _count: { select: { articles: true } } } }) };
  }
  @Post('admin/help/categories') @RequirePermissions('docs.manage')
  async createCategory(@Auth() a: AuthContext, @Body(new ZodPipe(categoryBody)) b: z.infer<typeof categoryBody>) {
    try {
      const c = await this.db.helpCategory.create({ data: b });
      await audit(this.db, a, 'help.category_created', 'HelpCategory', c.id, { slug: c.slug });
      return { data: c };
    } catch (e) { throw this.uniq(e); }
  }
  @Put('admin/help/categories/:id') @RequirePermissions('docs.manage')
  async updateCategory(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(categoryBody)) b: z.infer<typeof categoryBody>) {
    try {
      const c = await this.db.helpCategory.update({ where: { id }, data: b });
      await audit(this.db, a, 'help.category_updated', 'HelpCategory', c.id, { slug: c.slug });
      return { data: c };
    } catch (e) { throw this.uniq(e); }
  }

  private uniq(e: unknown) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return Errors.conflict('SLUG_TAKEN');
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') return Errors.notFound();
    return e;
  }
}

