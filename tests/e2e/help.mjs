// Help Center: visibility (public / signed-in / restricted / drafts never leak), admin lifecycle with revisions
// and audit, manual download authorisation, onboarding state. Creates its own test-owned articles only.
import { createTeacher } from './_fixtures.mjs';
import { isolatedApi } from './_guard.mjs';
const API = await isolatedApi();
let pass = 0, fail = 0;
const check = (n, c, x = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${c ? '' : x}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', 'x-client': 'mobile', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 429) { await sleep(20000); return call(method, path, token, body); }
  const t = await r.text(); let b = null; try { b = t ? JSON.parse(t) : null; } catch { /* binary */ }
  return { status: r.status, body: b, raw: t, headers: r.headers };
}
for (let i = 0; i < 40; i++) { try { if ((await fetch(API + '/health/live')).ok) break; } catch {} await sleep(1000); }
const admin = (await call('POST', '/auth/login', null, { identifier: 'admin@dev.skh.local', password: 'Shipsara@2026' })).body.data.accessToken;
const tag = Math.random().toString(36).slice(2, 8).toLowerCase();
const T = await createTeacher(call, admin, tag.toUpperCase());

const cat = await call('POST', '/admin/help/categories', admin, { slug: `e2e-cat-${tag}`, titleEn: 'E2E category', titleSi: 'E2E කාණ්ඩය', descEn: null, descSi: null, icon: null, sortOrder: 1 });
check('admin creates category', cat.status === 201, cat.raw);
const base = { categoryId: cat.body.data.id, kind: 'ARTICLE', roles: [], permissions: [], summaryEn: null, summarySi: null, tags: [], keywords: [], contextKeys: [], related: [], sortOrder: 1 };
const mk = (slug, extra) => call('POST', '/admin/help/articles', admin, { ...base, slug, titleEn: `E2E ${slug}`, titleSi: `E2E සිං ${slug}`, bodyEn: `Body ${tag} <script>alert(1)</script>`, bodySi: `සිංහල ${tag}`, ...extra });
const pub = await mk(`e2e-pub-${tag}`, { visibility: 'PUBLIC', keywords: [`kw${tag}`] });
const signed = await mk(`e2e-signed-${tag}`, { visibility: 'SIGNED_IN' });
const adminOnly = await mk(`e2e-admin-${tag}`, { visibility: 'RESTRICTED', roles: ['INSTITUTE_ADMIN'] });
const teach = await mk(`e2e-teach-${tag}`, { visibility: 'RESTRICTED', roles: ['TEACHER'] });
const draft = await mk(`e2e-draft-${tag}`, { visibility: 'PUBLIC' });
check('articles created as drafts', [pub, signed, adminOnly, teach, draft].every((r) => r.status === 201 && r.body.data.status === 'DRAFT'), pub.raw);
check('duplicate slug refused', (await mk(`e2e-pub-${tag}`, { visibility: 'PUBLIC' })).status === 409);
check('unknown fields refused', (await call('POST', '/admin/help/articles', admin, { ...base, slug: `e2e-x-${tag}`, visibility: 'PUBLIC', titleEn: 'xx', titleSi: 'xx', bodyEn: 'a', bodySi: 'b', status: 'PUBLISHED' })).status === 400);
const draftSlug = `e2e-draft-${tag}`;
check('draft invisible by slug before publish', (await call('GET', `/help/articles/${draftSlug}`, admin)).status === 404);

for (const r of [pub, signed, adminOnly, teach]) await call('POST', `/admin/help/articles/${r.body.data.id}/status`, admin, { status: 'PUBLISHED' });
const missing = await mk(`e2e-nosi-${tag}`, { visibility: 'PUBLIC', bodySi: '' });
check('publish without Sinhala body refused', (await call('POST', `/admin/help/articles/${missing.body.data.id}/status`, admin, { status: 'PUBLISHED' })).body?.error?.code === 'HELP_TRANSLATION_MISSING');

const slugsFor = async (tok) => (await call('GET', `/help/articles?q=${tag}`, tok)).body.data.map((a) => a.slug);
const anon = await slugsFor(null), teacher = await slugsFor(T.token), adm = await slugsFor(admin);
check('anonymous sees only public', anon.length === 1 && anon[0] === `e2e-pub-${tag}`, JSON.stringify(anon));
check('teacher sees public, signed-in and teacher article', teacher.length === 3 && teacher.includes(`e2e-teach-${tag}`) && !teacher.includes(`e2e-admin-${tag}`), JSON.stringify(teacher));
check('admin sees admin-only article', adm.includes(`e2e-admin-${tag}`) && !adm.includes(draftSlug), JSON.stringify(adm));
check('search by keyword', (await call('GET', `/help/articles?q=kw${tag}`, null)).body.data.length === 1);
check('list hides gating fields', !('roles' in ((await call('GET', `/help/articles?q=${tag}`, null)).body.data[0] ?? { roles: 1 })));
check('restricted article 404 for anonymous by slug', (await call('GET', `/help/articles/e2e-teach-${tag}`, null)).status === 404);
check('restricted article 404 for other role', (await call('GET', `/help/articles/e2e-admin-${tag}`, T.token)).status === 404);
const one = await call('GET', `/help/articles/e2e-pub-${tag}`, null);
check('public article readable without login', one.status === 200);
check('rendered body escapes HTML', !one.body.data.htmlEn.html.includes('<script') && one.body.data.htmlEn.html.includes('&lt;script'));
check('draft never in search', !(await slugsFor(admin)).includes(draftSlug));

// Archive and revisions
const pid = pub.body.data.id;
await call('PUT', `/admin/help/articles/${pid}`, admin, { ...base, slug: `e2e-pub-${tag}`, visibility: 'PUBLIC', titleEn: `E2E edited ${tag}`, titleSi: 'සංස්කරණය', bodyEn: `Edited ${tag}`, bodySi: `සංස්කරණය ${tag}`, keywords: [`kw${tag}`] });
const detail = await call('GET', `/admin/help/articles/${pid}`, admin);
check('edit adds a revision', detail.status === 200 && detail.body.data.revisions.length >= 2, detail.raw.slice(0, 300));
const firstRev = detail.body.data.revisions.find((r) => r.version === 1);
check('restore older revision', (await call('POST', `/admin/help/articles/${pid}/restore/${firstRev.id}`, admin)).status === 200 && (await call('GET', `/help/articles/e2e-pub-${tag}`, null)).body.data.titleEn === `E2E e2e-pub-${tag}`);
await call('POST', `/admin/help/articles/${pid}/status`, admin, { status: 'ARCHIVED' });
check('archived article disappears', (await call('GET', `/help/articles/e2e-pub-${tag}`, null)).status === 404 && !(await slugsFor(null)).includes(`e2e-pub-${tag}`));
const aud = await call('GET', `/admin/audit?action=help.article_&pageSize=50`, admin);
const acts = new Set((aud.body?.data ?? []).filter((r) => r.resourceId === pid).map((r) => r.action));
check('audit log records lifecycle', ['help.article_created', 'help.article_updated', 'help.article_published', 'help.article_restored', 'help.article_archived'].every((x) => acts.has(x)), JSON.stringify([...acts]));

// Permission boundary
check('teacher cannot list admin articles', (await call('GET', '/admin/help/articles', T.token)).status === 403);
check('teacher cannot create article', (await call('POST', '/admin/help/articles', T.token, { ...base, slug: `e2e-t-${tag}`, visibility: 'PUBLIC', titleEn: 'xx', titleSi: 'xx', bodyEn: 'a', bodySi: 'b' })).status === 403);
check('anonymous cannot use admin API', (await call('GET', '/admin/help/articles', null)).status === 401);

// Manual downloads
const dl = (f, tok) => call('GET', `/help/downloads/${f}`, tok);
const pubDl = await dl('public.en.md', null);
check('public manual downloadable anonymously (or not built)', pubDl.status === 200 || pubDl.body?.error?.code === 'MANUAL_NOT_BUILT', String(pubDl.status));
check('restricted manual 401 when anonymous', (await dl('admin.en.pdf', null)).status === 401);
check('restricted manual 404 for other role', (await dl('admin.en.pdf', T.token)).status === 404);
const tDl = await dl('teacher.en.md', T.token);
check('teacher downloads teacher manual (or not built)', tDl.status === 200 || tDl.body?.error?.code === 'MANUAL_NOT_BUILT');
if (tDl.status === 200) check('restricted manual not cached', tDl.headers.get('cache-control') === 'private, no-store');
check('path traversal refused', (await dl('..%2F..%2Fpackage.json', admin)).status === 404);
check('download list for anonymous only public', (await call('GET', '/help/downloads', null)).body.data.every((m) => !m.restricted));

// Onboarding
check('onboarding starts NEW', (await call('GET', '/me/onboarding', T.token)).body.data.status === 'NEW');
check('onboarding saves step', (await call('PUT', '/me/onboarding', T.token, { status: 'ACTIVE', step: 2 })).body.data.step === 2);
check('onboarding skip persists', (await call('PUT', '/me/onboarding', T.token, { status: 'SKIPPED', step: 2 }), (await call('GET', '/me/onboarding', T.token)).body.data.status === 'SKIPPED'));
check('onboarding rejects bad status', (await call('PUT', '/me/onboarding', T.token, { status: 'HACKED', step: 1 })).status === 400);
check('onboarding needs login', (await call('GET', '/me/onboarding', null)).status === 401);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
