import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { isolatedApi } from '../e2e/_guard.mjs';

export const PW = 'Shipsara@2026';
export const API = await isolatedApi();
export const { WEB, WEB_SHOTS: SHOTS } = process.env;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(WEB ?? '')) throw new Error('Run browser suites with pnpm test:web.');
mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
export const check = (name, ok, extra = '') => { ok ? pass++ : fail++; if (!ok) console.log(`FAIL  ${name}  ${extra}`); };
export const done = async () => { await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); };

/** Uses the installed Chrome (or Edge), so no browser download is needed. */
export const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });

/** A fresh visitor. Third-party addresses (maps, YouTube) are blocked: the tests must not depend on them. */
export async function visitor({ width = 1440, height = 900, locale = 'en', ...rest } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', ...rest });
  await context.addCookies([{ name: 'skh_locale', value: locale, url: WEB }]);
  await context.route((url) => !['127.0.0.1'].includes(url.hostname) && /^https?:$/.test(url.protocol), (r) => r.abort());
  const page = await context.newPage();
  page.problems = [];
  page.on('pageerror', (e) => page.problems.push(`crash: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) page.problems.push(`console: ${m.text().slice(0, 300)}`); });
  page.on('response', (r) => { if (r.url().startsWith(WEB) && r.status() >= 500) page.problems.push(`${r.status()} ${r.url()}`); });
  return { context, page };
}
export const login = async (page, id, password = PW) => {
  const r = await page.request.post(`${WEB}/api/v1/auth/login`, { data: { identifier: id, password } });
  if (!r.ok()) throw new Error(`login ${id}: ${r.status()} ${await r.text()}`);
};
/** Elements that make the page scroll sideways. Parts that scroll inside their own box are fine. */
export const overflow = (page) => page.evaluate(() => {
  const w = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth <= w + 1) return [];
  return [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > w + 1).slice(0, 4).map((e) => `${e.tagName}.${String(e.className?.baseVal ?? e.className).slice(0, 50)}`);
});
export const shot = (page, name, fullPage = true) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage });

export async function signInPage(page,identifier,path){
  await page.goto(WEB + '/login?next=' + encodeURIComponent(path));
  await page.locator('input[autocomplete="username"]').fill(identifier);
  await page.locator('input[type=password]').fill(PW);
  await page.locator('input[type=password]').press('Enter');
  await page.waitForURL(WEB+path);
}
