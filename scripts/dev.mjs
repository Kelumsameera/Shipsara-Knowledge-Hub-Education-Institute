#!/usr/bin/env node
// Unified local startup: embedded PostgreSQL (if :5433 is free), migrations, API, worker and web.
// Usage: node scripts/dev.mjs   (Ctrl+C stops the processes this script started; existing DB data is kept)
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const kids = [];
// Each service also writes to .dev-logs/<name>.log (truncated per start) so E2E tests can read worker output deterministically.
const logDir = path.join(root, '.dev-logs'); mkdirSync(logDir, { recursive: true });
const portOpen = (port) => new Promise((r) => { const s = net.connect(port, '127.0.0.1'); s.on('connect', () => { s.end(); r(true); }); s.on('error', () => r(false)); });
const wait = async (port, ms = 60_000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await portOpen(port)) return; await new Promise((r) => setTimeout(r, 500)); } throw new Error(`port ${port} did not open`); };

function run(name, cwd, cmd, args) {
  const p = spawn(cmd, args, { cwd: path.join(root, cwd), shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
  const file = createWriteStream(path.join(logDir, `${name}.log`), { flags: 'w' });
  const tag = (l) => { process.stdout.write(`[${name}] ${l}\n`); file.write(l + '\n'); };
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => String(d).split(/\r?\n/).filter(Boolean).forEach(tag));
  p.on('exit', (c) => tag(`exited (${c})`));
  kids.push(p);
  return p;
}
const once = (name, cwd, cmd, args) => new Promise((res, rej) => run(name, cwd, cmd, args).on('exit', (c) => (c === 0 ? res() : rej(new Error(`${name} failed`)))));
const retry = async (name, cwd, cmd, args, attempts = 12) => {
  let last;
  for (let i = 1; i <= attempts; i++) {
    try { await once(name, cwd, cmd, args); return; }
    catch (error) {
      last = error;
      if (i < attempts) { console.log(`[${name}] database still recovering; retry ${i + 1}/${attempts}`); await new Promise((r) => setTimeout(r, 1500)); }
    }
  }
  throw last;
};

if (await portOpen(5433)) console.log('[db] PostgreSQL already listening on :5433, reusing it');
else { run('db', 'scripts/devdb', 'node', ['start.mjs']); await wait(5433); }
await retry('migrate', 'packages/database', 'npx', ['prisma', 'migrate', 'deploy']);
for (const [port, name] of [[4000, 'api'], [3000, 'web']]) if (await portOpen(port)) console.log(`[${name}] :${port} already in use, skipping`);
if (!(await portOpen(4000))) run('api', 'apps/api', 'node', ['--env-file=.env', '-r', 'ts-node/register/transpile-only', 'src/main.ts']);
run('worker', 'apps/worker', 'node', ['--env-file=.env', '-r', 'ts-node/register/transpile-only', 'src/main.ts']);
if (!(await portOpen(3000))) run('web', 'apps/web', 'npx', ['next', 'dev', '-p', '3000']);
console.log('\n  Web  http://localhost:3000\n  API  http://localhost:4000/api/v1   Docs http://localhost:4000/api/docs\n');
const stop = () => { for (const k of kids) k.kill(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
