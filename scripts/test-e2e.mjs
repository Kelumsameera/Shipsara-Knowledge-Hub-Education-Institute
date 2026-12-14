import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, mkdtempSync, openSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const root = fileURLToPath(new URL('../', import.meta.url));
const dbDir = path.join(root, 'packages/database');
const { PrismaClient } = createRequire(path.join(dbDir, 'package.json'))('@prisma/client');
const target = URL.parse(process.env.TEST_DATABASE_URL ?? '');
if (!target || !['postgres:', 'postgresql:'].includes(target.protocol) ||
    !['localhost', '127.0.0.1'].includes(target.hostname) ||
    target.pathname !== '/skh_test' || target.search || target.hash) {
  throw new Error('TEST_DATABASE_URL must specify a local PostgreSQL server and the /skh_test database namespace.');
}

// `--web` also builds the website and runs the browser suites in tests/web against it.
const web = process.argv.includes('--web');
const named = process.argv.slice(2).filter((name) => !name.startsWith('--'));
const suiteDir = path.join(root, web ? 'tests/web' : 'tests/e2e');
const available = readdirSync(suiteDir).filter((name) => name.endsWith('.mjs') && !name.startsWith('_') && name !== 'hold.mjs');
const suites = named.length ? named.map((name) => name + '.mjs') : available;
if (suites.some((suite) => !available.includes(suite) && !(web && suite === 'hold.mjs'))) throw new Error('Unknown E2E suite.');

const marker = randomBytes(16).toString('hex');
const database = 'skh_test_' + marker;
target.pathname = '/postgres';
const maintenance = new PrismaClient({ datasourceUrl: target.href });
target.pathname = '/' + database;
const freePort = () => new Promise((resolve, reject) => {
  const listener = net.createServer();
  listener.once('error', reject);
  listener.listen(0, '127.0.0.1', () => {
    const { port } = listener.address();
    listener.close(() => resolve(port));
  });
});
const port = await freePort();

const scratch = mkdtempSync(path.join(os.tmpdir(), 'skh-e2e-'));
const env = {
  // Build a narrow environment so real provider configuration is not inherited by the test worker.
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => /^(PATH|SYSTEMROOT|WINDIR|TEMP|TMP|USERPROFILE|LOCALAPPDATA|APPDATA|COMSPEC|PATHEXT)$/i.test(key))),
  NODE_ENV: 'test',
  // The suites watch the dedicated worker's log, so the API must not process jobs itself.
  EMBEDDED_WORKER: 'false',
  // Local-only webhook secret the Zoom suite signs with (no real Zoom credentials are used).
  ZOOM_WEBHOOK_SECRET: 'local-zoom-webhook-test-secret',
  DATABASE_URL: target.href,
  PORT: String(port),
  API: `http://127.0.0.1:${port}/api/v1`,
  SKH_E2E_MARKER: marker,
  JWT_SECRET: randomBytes(32).toString('hex'),
  APP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  QR_SIGNING_SECRET: randomBytes(32).toString('hex'),
  // The website (and each suite) signs the visitor address with this; the API checks it.
  EMAIL_RELAY_SECRET: randomBytes(32).toString('hex'),
  PAYHERE_MERCHANT_ID: 'TEST-LOCAL-0000',
  PAYHERE_MERCHANT_SECRET: 'local-test-secret-not-real',
  PAYHERE_SANDBOX: 'true',
  STORAGE_DIR: path.join(scratch, 'storage'),
  WORKER_LOG: path.join(scratch, 'worker.log'),
  // Optional local PostgreSQL client tools: enables the real backup + isolated restore drill in the backup suite.
  ...(process.env.PG_BIN ? { PG_BIN: process.env.PG_BIN, PG_DUMP_PATH: path.join(process.env.PG_BIN, process.platform === 'win32' ? 'pg_dump.exe' : 'pg_dump') } : {}),
  // Optional local S3-compatible server (e.g. `moto_server -p 5055`) for the object-storage suite. Never a real bucket.
  ...(process.env.E2E_S3_ENDPOINT && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(process.env.E2E_S3_ENDPOINT) ? {
    S3_ENDPOINT: process.env.E2E_S3_ENDPOINT, S3_REGION: 'us-east-1', S3_BUCKET: 'skh-e2e', S3_FORCE_PATH_STYLE: 'true',
    S3_ACCESS_KEY_ID: process.env.E2E_S3_ACCESS_KEY || 'local-test', S3_SECRET_ACCESS_KEY: process.env.E2E_S3_SECRET_KEY || 'local-test-secret', E2E_S3_SECRET: process.env.E2E_S3_SECRET_KEY || 'local-test-secret', E2E_S3_ENDPOINT: process.env.E2E_S3_ENDPOINT,
  } : {}),
};

if (web) Object.assign(env, {
  WEB: `http://127.0.0.1:${await freePort()}`,
  WEB_SHOTS: process.env.WEB_SHOTS ?? path.join(scratch, 'screenshots'),
  API_INTERNAL_URL: `http://127.0.0.1:${port}`,
  NEXT_DIST_DIR: '.next-check',
  NEXT_TELEMETRY_DISABLED: '1',
  ...(process.env.CHROME_PATH ? { CHROME_PATH: process.env.CHROME_PATH } : {}),
});

const children = [];
let interrupted = false;
function stopChildren() {
  for (const { child } of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }
}
function interrupt() {
  interrupted = true;
  stopChildren();
}
process.on('SIGINT', interrupt);
process.on('SIGTERM', interrupt);

function start(cwd, args, log, extra = {}, _label) {
  if (interrupted) throw new Error('E2E run interrupted.');
  const fd = log ? openSync(log, 'w', 0o600) : undefined;
  const child = spawn(process.execPath, args, {
    cwd, env: { ...env, ...extra }, stdio: fd === undefined ? 'inherit' : ['ignore', fd, fd],
  });
  if (fd !== undefined) closeSync(fd);
  const done = new Promise((resolve) => {
    child.once('error', () => resolve(1));
    child.once('close', (code) => resolve(code ?? 1));
  });
  children.push({ child, done });
  return done;
}

async function run(cwd, args, log, extra) {
  if (await start(cwd, args, log, extra)) throw new Error(`${args[0]} failed`);
}

let created = false;
try {
  await maintenance.$executeRawUnsafe(`CREATE DATABASE "${database}" TEMPLATE template0 ENCODING 'UTF8'`);
  created = true;
  await run(dbDir, ['node_modules/prisma/build/index.js', 'migrate', 'deploy']);
  await run(dbDir, ['node_modules/ts-node/dist/bin.js', 'prisma/seed.ts', '--demo']);
  const db = new PrismaClient({ datasourceUrl: target.href });
  try {
    await db.cmsPage.create({
      data: { slug: 'e2e-' + marker, titleEn: 'E2E database marker', bodyEn: marker, isPublished: true },
    });
  } finally {
    await db.$disconnect();
  }
  const apiLog = path.join(scratch, 'api.log');
  start(path.join(root, 'apps/api'), ['-r', 'ts-node/register/transpile-only', 'src/main.ts'], apiLog);
  start(path.join(root, 'apps/worker'), ['-r', 'ts-node/register/transpile-only', 'src/main.ts'], env.WORKER_LOG);
  for (let attempt = 0; ; attempt++) {
    if (interrupted) throw new Error('E2E run interrupted.');
    const response = await fetch(env.API + '/public/pages/e2e-' + marker, {
      redirect: 'error', signal: AbortSignal.timeout(1_000),
    }).catch(() => null);
    if (response?.ok && (await response.json()).data?.bodyEn === marker) break;
    if (attempt >= 59) throw new Error('Isolated API failed to start.');
    await delay(500);
  }
  if (web) {
    const webDir = path.join(root, 'apps/web'); const next = 'node_modules/next/dist/bin/next'; const production = { NODE_ENV: 'production', PUBLIC_WEB_URL: env.WEB };
    console.log('Building the website…');
    for (const name of ['config', 'validation', 'i18n', 'types']) await run(path.join(root, 'packages', name), [path.join(root, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json']);
    await run(webDir, [next, 'build'], path.join(scratch, 'web-build.log'), production);
    start(webDir, [next, 'start', '-H', '127.0.0.1', '-p', new URL(env.WEB).port], path.join(scratch, 'web.log'), production);
    for (let attempt = 0; ; attempt++) {
      if (interrupted) throw new Error('E2E run interrupted.');
      if ((await fetch(env.WEB + '/robots.txt', { signal: AbortSignal.timeout(2_000) }).catch(() => null))?.ok) break;
      if (attempt >= 59) throw new Error('The website failed to start.');
      await delay(500);
    }
    console.log(`Website ${env.WEB}, API ${env.API}, screenshots ${env.WEB_SHOTS}`);
  }
  const failed = [];
  for (const [index, suite] of suites.entries()) {
    const suiteIp = `127.0.0.${index + 1}`;
    if (await start(root, [...(web ? [] : ['--import', pathToFileURL(path.join(suiteDir, '_client.mjs')).href]), path.join(suiteDir, suite)], undefined, { API: `http://${suiteIp}:${port}/api/v1` })) failed.push(suite);
  }
  if (failed.length) throw new Error(`Failed E2E suites: ${failed.join(', ')}`);
} catch (error) {
  console.error(error.message);
  console.error('Test diagnostics: ' + scratch);
  process.exitCode = 1;
} finally {
  stopChildren();
  await Promise.all(children.map(({ done }) => done));
  try {
    if (created) await maintenance.$executeRawUnsafe(`DROP DATABASE "${database}" WITH (FORCE)`);
  } finally {
    await maintenance.$disconnect();
  }
  if (!process.exitCode) rmSync(scratch, { recursive: true });
}
