// Takes real Help Center screenshots from an ISOLATED stack with fictional data only:
// a brand-new database on a LOCAL PostgreSQL server (migrated, demo-seeded, help imported), its own API and web
// processes on free ports, headless Chrome. The database is dropped afterwards. Never point this at real data.
//   SHOTS_DATABASE_URL=postgresql://user:pass@localhost:5433/postgres node scripts/docs/screenshots.mjs
// Output: apps/web/public/help-media/<name>.<en|si>.png
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { createRequire } from 'node:module';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { root, mediaDir } from './lib.mjs';
import { withBrowser } from './cdp.mjs';

const adminUrl = new URL(process.env.SHOTS_DATABASE_URL ?? '');
if (!/^(localhost|127\.0\.0\.1)$/.test(adminUrl.hostname)) { console.error('SHOTS_DATABASE_URL must be a LOCAL PostgreSQL server'); process.exit(2); }
const SHOTS = [
  { name: 'help-center', path: '/help' },
  { name: 'help-article', path: '/help/taking-attendance' },
  { name: 'admin-documentation', path: '/admin/documentation', login: true },
  { name: 'onboarding-card', path: '/admin', login: true },
];
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });
const db = `skh_docs_shots_${randomBytes(4).toString('hex')}`;
const target = new URL(adminUrl.href); target.pathname = '/' + db;
const [apiPort, webPort] = [await freePort(), await freePort()];
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(PATH|SYSTEMROOT|WINDIR|TEMP|TMP|USERPROFILE|LOCALAPPDATA|APPDATA|COMSPEC|PATHEXT)$/i.test(k))),
  NODE_ENV: 'development', DATABASE_URL: target.href, PORT: String(apiPort), WEB_ORIGIN: `http://localhost:${webPort}`, EMBEDDED_WORKER: 'false',
  JWT_SECRET: randomBytes(32).toString('hex'), APP_ENCRYPTION_KEY: randomBytes(32).toString('base64'), QR_SIGNING_SECRET: randomBytes(16).toString('hex'),
  API_INTERNAL_URL: `http://127.0.0.1:${apiPort}`, NEXT_TELEMETRY_DISABLED: '1', NEXT_DIST_DIR: '.next-docs-shots',
};
const kids = [];
const run = (cwd, cmd, args, wait = true) => { const p = spawn(cmd, args, { cwd: path.join(root, cwd), env, shell: process.platform === 'win32', stdio: wait ? 'inherit' : 'ignore' }); kids.push(p); return wait ? new Promise((r, j) => p.on('exit', (c) => (c ? j(new Error(`${cmd} ${args.join(' ')} failed`)) : r()))) : p; };
async function waitHttp(url, ms = 240_000) { const t = Date.now(); while (Date.now() - t < ms) { try { if ((await fetch(url)).status < 500) return; } catch { /* starting */ } await delay(1000); } throw new Error(`${url} did not come up`); }
const { PrismaClient } = createRequire(path.join(root, 'packages/database/package.json'))('@prisma/client');
const psql = async (sql) => { const c = new PrismaClient({ datasourceUrl: adminUrl.href }); try { await c.$executeRawUnsafe(sql); } finally { await c.$disconnect(); } };

try {
  await psql(`CREATE DATABASE "${db}" TEMPLATE template0 ENCODING 'UTF8'`);
  await run('packages/database', 'node', ['node_modules/prisma/build/index.js', 'migrate', 'deploy']);
  await run('packages/database', 'node', ['node_modules/ts-node/dist/bin.js', 'prisma/seed.ts', '--demo']);
  await run('.', 'node', ['scripts/docs/import-help.mjs']);
  run('apps/api', 'node', ['-r', 'ts-node/register/transpile-only', 'src/main.ts'], false);
  run('apps/web', 'node', ['node_modules/next/dist/bin/next', 'dev', '-p', String(webPort)], false);
  await waitHttp(`http://127.0.0.1:${apiPort}/api/v1/health/live`);
  await waitHttp(`http://localhost:${webPort}/help`);
  const login = await (await fetch(`http://127.0.0.1:${apiPort}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-client': 'mobile' }, body: JSON.stringify({ identifier: 'superadmin@dev.skh.local', password: 'Shipsara@2026' }) })).json();
  const token = login.data.accessToken;
  mkdirSync(mediaDir, { recursive: true });
  await withBrowser(async (cdp) => {
    await cdp.send('Network.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    for (const lang of ['en', 'si']) {
      for (const s of SHOTS) {
        await cdp.send('Network.clearBrowserCookies');
        await cdp.send('Network.setCookie', { name: 'skh_locale', value: lang, url: `http://localhost:${webPort}/` });
        if (s.login) await cdp.send('Network.setCookie', { name: 'skh_access', value: token, url: `http://localhost:${webPort}/`, httpOnly: true });
        const loaded = cdp.event('Page.loadEventFired');
        await cdp.send('Page.navigate', { url: `http://localhost:${webPort}${s.path}` });
        await loaded; await delay(s.login ? 6000 : 3000); // client data fetches + first-compile in dev
        const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
        writeFileSync(path.join(mediaDir, `${s.name}.${lang}.png`), Buffer.from(r.data, 'base64'));
        console.log(`shot ${s.name}.${lang}.png`);
      }
    }
  });
} finally {
  for (const k of kids) { try { process.platform === 'win32' ? spawn('taskkill', ['/pid', String(k.pid), '/T', '/F']) : k.kill(); } catch { /* gone */ } }
  await delay(3000);
  await psql(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`).catch((e) => console.error('drop failed:', e.message));
}
