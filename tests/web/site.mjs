// The public website in a real browser: every page, both languages, phone to wide screen, links, pictures and search data.
import { API, WEB, check, done, overflow, shot, visitor } from './_browser.mjs';
const get = async (p) => (await (await fetch(API + p)).json()).data;
const [classes, courses, teachers] = await Promise.all([get('/public/classes'), get('/public/courses'), get('/public/teachers')]);
const PAGES = ['/', '/courses', '/classes', '/teachers', '/events', '/gallery', '/contact', '/register', '/login', '/forgot-password', '/help', '/p/about', '/p/faq', '/p/privacy', '/p/terms', '/p/refunds', '/p/safety',
  ...(classes[0] ? [`/classes/${classes[0].id}`] : []), ...(courses[0] ? [`/courses/${courses[0].slug}`] : []), ...(teachers[0] ? [`/teachers/${teachers[0].id}`] : [])];
const links = new Map();

for (const locale of ['si', 'en']) {
  const { context, page } = await visitor({ locale });
  for (const p of PAGES) {
    page.problems.length = 0;
    const r = await page.goto(WEB + p, { waitUntil: 'load' });
    const at = `${locale} ${p}`;
    check(`${at} opens`, r.status() === 200, String(r.status()));
    check(`${at} has one main heading`, (await page.locator('h1').count()) === 1, String(await page.locator('h1').count()));
    check(`${at} has a title and language`, (await page.title()).length > 5 && (await page.locator('html').getAttribute('lang')) === locale, await page.title());
    check(`${at} shows no missing text key`, !/\b(web|nav|ui|errors|actions|lms|auth)\.[a-z]\w+/.test(await page.locator('body').innerText()), (await page.locator('body').innerText()).match(/\b(web|nav|ui|errors|actions|lms|auth)\.[a-z]\w+/)?.[0]);
    for (const width of [320, 360, 390, 430, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const wide = await overflow(page); check(`${at} fits ${width}px`, !wide.length, wide.join(' | '));
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    const broken = await page.evaluate(async () => {
      const own = [...document.images].filter((i) => i.currentSrc.startsWith(location.origin) || i.src.startsWith(location.origin));
      own.forEach((i) => { i.loading = 'eager'; });
      await Promise.all(own.map((i) => i.decode().catch(() => {})));
      return own.filter((i) => !i.naturalWidth).map((i) => i.src);
    });
    check(`${at} pictures load`, !broken.length, broken.join(' '));
    check(`${at} has no script errors`, !page.problems.length, page.problems.join(' | '));
    for (const h of await page.locator('a[href^="/"]').evaluateAll((a) => a.map((x) => x.getAttribute('href').split('#')[0]).filter(Boolean))) links.set(h, p);
    const name = `${locale}${p === '/' ? '/home' : p.replace(/[0-9a-f-]{36}/, 'detail')}`.replaceAll('/', '-');
    await shot(page, `${name}-desktop`); await page.setViewportSize({ width: 390, height: 844 }); await shot(page, `${name}-mobile`);
  }
  await context.close();
}
for (const [href, from] of links) {
  if (href.startsWith('/api/') || href.endsWith('.apk')) continue;
  const r = await fetch(WEB + href, { redirect: 'manual' });
  check(`link ${href} (on ${from}) works`, r.status < 400, String(r.status));
}

const { context, page } = await visitor({ locale: 'en', width: 390, height: 844 });
check('unknown address answers 404 with our own page', (await page.goto(`${WEB}/no-such-page`)).status() === 404 && (await page.locator('.site-foot').count()) === 1);
check('unknown class is 404', (await page.goto(`${WEB}/classes/00000000-0000-4000-8000-000000000000`)).status() === 404);
check('unknown course is 404', (await page.goto(`${WEB}/courses/no-such-course`)).status() === 404);
await page.goto(WEB);
await page.locator('.site-menu-btn').click();
check('phone menu opens', await page.locator('#site-drawer').isVisible());
await page.keyboard.press('Escape');
check('Escape closes the phone menu', !(await page.locator('#site-drawer').isVisible()));

// Search engines
const robots = await (await fetch(`${WEB}/robots.txt`)).text();
check('robots keeps portals out and /teachers in', /Disallow: \/admin\/$/m.test(robots) && /Disallow: \/teacher\/$/m.test(robots) && !/Disallow: \/teacher$/m.test(robots), robots);
const sitemap = await (await fetch(`${WEB}/sitemap.xml`)).text();
const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
check('sitemap lists classes and courses, not the login', listed.some((u) => u.includes('/classes/')) && listed.some((u) => u.includes('/courses/')) && !listed.some((u) => u.endsWith('/login')), listed.join(' '));
for (const u of listed) {
  const html = await (await fetch(u)).text();
  check(`${new URL(u).pathname} may be indexed and names its own address`, !/<meta name="robots" content="noindex/.test(html) && html.includes('rel="canonical"'), '');
  check(`${new URL(u).pathname} has a description and link picture`, /<meta name="description" content="[^"]{20,}/.test(html) && html.includes('og:image'));
  for (const [, json] of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) { let ok = true; try { JSON.parse(json); } catch { ok = false; } check(`${new URL(u).pathname} structured data is valid JSON`, ok); }
}
// The visitor address reaches the API signed, so one visitor cannot use up another's sign-in attempts.
const tryLogin = (ip) => fetch(`${WEB}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify({ identifier: 'nobody@example.test', password: 'wrong-password-1' }) }).then((r) => r.status);
let last = 0; for (let i = 0; i < 35 && last !== 429; i++) last = await tryLogin('203.0.113.10');
check('one address is slowed down after many sign-ins', last === 429, String(last));
check('another address is not affected', (await tryLogin('203.0.113.11')) === 401);
await context.close();
await done();
