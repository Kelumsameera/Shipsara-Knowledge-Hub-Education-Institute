// Imports the Help Center articles shipped in docs/help into the database.
// - Categories and articles are created when missing (articles PUBLISHED, revision 1 "Imported from docs/help").
// - An existing article is updated from the repository ONLY while no administrator has edited it (updatedById is null);
//   anything edited in Admin → Documentation is left untouched and reported.
// Usage (from the repo root): node --env-file=.env scripts/docs/import-help.mjs [--dry-run]
import { createRequire } from 'node:module';
import path from 'node:path';
import { root, loadArticles, loadCategories } from './lib.mjs';

const { PrismaClient } = createRequire(path.join(root, 'packages/database/package.json'))('@prisma/client');
const dry = process.argv.includes('--dry-run');
// The hosted database can be slow: allow each article (3 writes) up to 30 seconds.
const db = new PrismaClient({ transactionOptions: { maxWait: 15_000, timeout: 30_000 } });
const FIELDS = ['kind', 'visibility', 'roles', 'permissions', 'titleEn', 'titleSi', 'summaryEn', 'summarySi', 'bodyEn', 'bodySi', 'tags', 'keywords', 'contextKeys', 'related', 'sortOrder'];

async function main() {
  const cats = new Map();
  for (const c of loadCategories()) {
    const data = { slug: c.slug, titleEn: c.titleEn, titleSi: c.titleSi, descEn: c.descEn ?? null, descSi: c.descSi ?? null, icon: c.icon ?? null, sortOrder: c.order ?? 0 };
    const cur = await db.helpCategory.findUnique({ where: { slug: c.slug } });
    if (cur) cats.set(c.slug, cur.id);
    else if (!dry) cats.set(c.slug, (await db.helpCategory.create({ data })).id);
    console.log(`${cur ? 'keep' : dry ? 'would create' : 'created'} category ${c.slug}`);
  }
  const counts = { created: 0, updated: 0, unchanged: 0, kept: 0 };
  for (const a of loadArticles()) {
    const data = Object.fromEntries(FIELDS.map((k) => [k, a[k]]));
    data.categoryId = a.category ? cats.get(a.category) ?? null : null;
    const cur = await db.helpArticle.findUnique({ where: { slug: a.slug } });
    if (!cur) {
      counts.created++;
      if (!dry) await db.$transaction(async (tx) => {
        const art = await tx.helpArticle.create({ data: { slug: a.slug, ...data, status: 'PUBLISHED', publishedAt: new Date() } });
        await tx.helpArticleRevision.create({ data: { articleId: art.id, version: 1, snapshot: { slug: a.slug, ...data }, note: 'Imported from docs/help' } });
        await tx.auditLog.create({ data: { action: 'help.article_imported', resource: 'HelpArticle', resourceId: art.id, changes: { slug: a.slug } } });
      });
      continue;
    }
    if (cur.updatedById) { counts.kept++; console.log(`kept ${a.slug} (edited in Admin → Documentation)`); continue; }
    const changed = FIELDS.filter((k) => JSON.stringify(cur[k]) !== JSON.stringify(data[k])).concat(cur.categoryId !== data.categoryId ? ['categoryId'] : []);
    if (!changed.length) { counts.unchanged++; continue; }
    counts.updated++;
    if (!dry) await db.$transaction(async (tx) => {
      const art = await tx.helpArticle.update({ where: { id: cur.id }, data: { ...data, version: cur.version + 1 } });
      await tx.helpArticleRevision.create({ data: { articleId: art.id, version: art.version, snapshot: { slug: a.slug, ...data }, note: 'Updated from docs/help' } });
      await tx.auditLog.create({ data: { action: 'help.article_imported', resource: 'HelpArticle', resourceId: art.id, changes: { slug: a.slug, changed } } });
    });
  }
  console.log(`${dry ? '[dry run] ' : ''}articles: ${JSON.stringify(counts)}`);
}
main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => db.$disconnect());
