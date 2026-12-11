// Documentation checks (CI): en/si parity, unique slugs, required metadata, valid references,
// relative links inside docs/**, screenshot references and generated docs being current.
// Usage: node scripts/docs/check.mjs   (needs packages/config built)
import { existsSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { root, helpDir, mediaDir, config, loadArticles, loadCategories, parseDoc } from './lib.mjs';

const errors = [];
const err = (m) => errors.push(m);
const cats = loadCategories();
const catSlugs = new Set(cats.map((c) => c.slug));
if (catSlugs.size !== cats.length) err('categories.json: duplicate category slug');
for (const c of cats) if (!c.titleEn || !c.titleSi) err(`category ${c.slug}: titleEn/titleSi required`);

const en = readdirSync(path.join(helpDir, 'en')).filter((f) => f.endsWith('.md'));
const si = readdirSync(path.join(helpDir, 'si')).filter((f) => f.endsWith('.md'));
for (const f of en) if (!si.includes(f)) err(`missing Sinhala translation: docs/help/si/${f}`);
for (const f of si) if (!en.includes(f)) err(`Sinhala file without English source: docs/help/si/${f}`);

const arts = loadArticles();
const slugs = new Set();
const roles = new Set(Array.isArray(config.SYSTEM_ROLES) ? config.SYSTEM_ROLES : Object.keys(config.SYSTEM_ROLES));
const perms = new Set((config.PERMISSIONS ?? []).map((p) => (typeof p === 'string' ? p : p.key)));
const manualKeys = new Set(config.MANUALS.map((m) => m.key));
const contexts = config.HELP_CONTEXTS ?? {};
for (const a of arts) {
  const where = `docs/help/*/${a.slug}.md`;
  if (!config.HELP_SLUG_RE.test(a.slug)) err(`${where}: invalid slug`);
  if (slugs.has(a.slug)) err(`${where}: duplicate slug`); slugs.add(a.slug);
  if (!a.titleEn || !a.titleSi) err(`${where}: title required in both languages`);
  if (!a.summaryEn || !a.summarySi) err(`${where}: summary required in both languages`);
  if (!a.bodyEn || !a.bodySi) err(`${where}: body required in both languages`);
  if (!catSlugs.has(a.category)) err(`${where}: unknown category ${a.category}`);
  if (!['ARTICLE', 'FAQ', 'RELEASE_NOTE'].includes(a.kind)) err(`${where}: bad kind ${a.kind}`);
  if (!['PUBLIC', 'SIGNED_IN', 'RESTRICTED'].includes(a.visibility)) err(`${where}: bad visibility ${a.visibility}`);
  if (a.visibility === 'RESTRICTED' && !a.roles.length && !a.permissions.length) err(`${where}: RESTRICTED needs roles or permissions`);
  if (roles.size) for (const r of a.roles) if (!roles.has(r)) err(`${where}: unknown role ${r}`);
  if (perms.size) for (const p of a.permissions) if (!perms.has(p)) err(`${where}: unknown permission ${p}`);
  for (const m of a.manuals) if (!manualKeys.has(m)) err(`${where}: unknown manual ${m}`);
  for (const k of a.contextKeys) if (contexts[k] !== a.slug) err(`${where}: context ${k} not mapped to this slug in HELP_CONTEXTS`);
  for (const body of [a.bodyEn, a.bodySi]) {
    for (const m of body.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)) {
      const rel = m[1].replace(/^\/?help-media\//, '');
      if (/^https?:/.test(m[1]) || !existsSync(path.join(mediaDir, rel))) err(`${where}: missing screenshot ${m[1]}`);
    }
    for (const m of body.matchAll(/(?<!!)\[[^\]]*\]\(([a-z0-9-]+)\)/g)) if (!slugs.has(m[1]) && !arts.some((x) => x.slug === m[1])) err(`${where}: link to unknown article ${m[1]}`);
  }
}
for (const a of arts) for (const r of a.related) if (!slugs.has(r)) err(`${a.slug}: related article ${r} does not exist`);
for (const [k, s] of Object.entries(contexts)) if (!slugs.has(s)) err(`HELP_CONTEXTS.${k} → ${s}: no such article`);

// Relative links in all other Markdown under docs/ and root docs.
function walk(d) { return readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? (f === 'files' || f === 'help' ? [] : walk(p)) : f.endsWith('.md') ? [p] : []; }); }
const mdFiles = [...walk(path.join(root, 'docs')), ...['README.md', 'HANDOFF.md'].map((f) => path.join(root, f)).filter(existsSync)];
for (const f of mdFiles) {
  const body = parseDoc(f).body.replace(/```[\s\S]*?```/g, '');
  for (const m of body.matchAll(/\]\(([^)\s#]+)(#[^)\s]*)?\)/g)) {
    const t = m[1];
    if (/^(https?:|mailto:|tel:|\/)/.test(t)) continue;
    if (!existsSync(path.resolve(path.dirname(f), decodeURI(t)))) err(`${path.relative(root, f)}: broken link ${t}`);
  }
}

// Generated docs current?
const gen = spawnSync(process.execPath, [path.join(root, 'scripts/docs/generate.mjs'), '--check'], { encoding: 'utf8' });
if (gen.status !== 0) err(`generated docs are stale: run pnpm docs:generate\n${gen.stdout}${gen.stderr}`);

if (errors.length) { console.error(`docs check: ${errors.length} problem(s)\n- ${errors.join('\n- ')}`); process.exit(1); }
console.log(`docs check OK: ${arts.length} articles, ${cats.length} categories, ${mdFiles.length} other docs`);
