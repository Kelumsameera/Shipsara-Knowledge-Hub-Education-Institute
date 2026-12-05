// Fails if the web/mobile apps use a literal translation key that does not exist in packages/i18n (en).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { messages } = require('../packages/i18n/dist/index.js');
const en = messages.en;
const has = (k) => k.split('.').reduce((o, p) => (o && typeof o === 'object' ? o[p] : undefined), en) !== undefined;
const files = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (f === 'node_modules' || f.startsWith('.next')) continue; statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) && files.push(p); } };
for (const d of process.argv.slice(2)) walk(d);
const missing = new Set();
for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/\bt\(\s*'([a-zA-Z][\w]*(?:\.[\w]+)+)'/g)) if (!has(m[1])) missing.add(`${m[1]}  (${f})`);
if (missing.size) { console.log([...missing].join('\n')); process.exit(1); }
console.log(`i18n keys OK (${files.length} files)`);
