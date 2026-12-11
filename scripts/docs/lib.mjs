// Shared helpers for the documentation tooling. Source of truth: docs/help/{en,si}/*.md + docs/help/categories.json.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export const helpDir = path.join(root, 'docs/help');
export const mediaDir = path.join(root, 'apps/web/public/help-media');
const require = createRequire(import.meta.url);
/** @skh/config must be built (pnpm --filter @skh/config exec tsc -p tsconfig.json). */
export const config = require(path.join(root, 'packages/config/dist/index.js'));

/** Minimal front-matter parser: `key: value` and `key: [a, b]`. */
export function parseDoc(file) {
  const raw = readFileSync(file, 'utf8').replace(/\r\n?/g, '\n');
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(raw);
  if (!m) return { meta: {}, body: raw, raw };
  const meta = {};
  for (const line of m[1].split('\n')) {
    const kv = /^([A-Za-z][\w]*):\s*(.*)$/.exec(line);
    if (!kv) continue;
    const v = kv[2].trim();
    meta[kv[1]] = v.startsWith('[') && v.endsWith(']') ? v.slice(1, -1).split(',').map((x) => x.trim()).filter(Boolean) : /^\d+$/.test(v) ? Number(v) : v;
  }
  return { meta, body: raw.slice(m[0].length), raw };
}

export function loadCategories() { return JSON.parse(readFileSync(path.join(helpDir, 'categories.json'), 'utf8')); }

/** All articles with both languages merged. Metadata lives in the English file; the Sinhala file carries title/summary. */
export function loadArticles() {
  const slugs = readdirSync(path.join(helpDir, 'en')).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)).sort();
  return slugs.map((slug) => {
    const en = parseDoc(path.join(helpDir, 'en', `${slug}.md`));
    const siFile = path.join(helpDir, 'si', `${slug}.md`);
    const si = existsSync(siFile) ? parseDoc(siFile) : { meta: {}, body: '' };
    const m = en.meta;
    return {
      slug, category: m.category ?? null, kind: m.kind ?? 'ARTICLE', visibility: m.visibility ?? 'RESTRICTED',
      roles: m.roles ?? [], permissions: m.permissions ?? [], tags: m.tags ?? [], keywords: (m.keywords ?? []).map((k) => String(k).toLowerCase()),
      contextKeys: m.context ?? [], related: m.related ?? [], sortOrder: m.order ?? 100, manuals: m.manuals ?? [],
      titleEn: m.title ?? '', summaryEn: m.summary ?? null, bodyEn: en.body.trim(),
      titleSi: si.meta.title ?? '', summarySi: si.meta.summary ?? null, bodySi: si.body.trim(),
    };
  });
}
