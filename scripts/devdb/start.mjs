// Local PostgreSQL for development when Docker is unavailable (Windows-friendly).
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'fs';
const dir = new URL('./data', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const pg = new EmbeddedPostgres({ databaseDir: dir, user: 'skh', password: 'skh_dev_password', port: 5433, persistent: true, initdbFlags: ['--encoding=UTF8', '--locale=C'] });
if (!existsSync(dir)) await pg.initialise();
await pg.start();
// Sinhala text requires UTF-8; create explicitly from template0 regardless of cluster default.
const client = pg.getPgClient();
await client.connect();
const { rowCount } = await client.query("SELECT 1 FROM pg_database WHERE datname = 'skh_dev'");
if (!rowCount) await client.query("CREATE DATABASE skh_dev ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0");
await client.end();
console.log('PostgreSQL ready: postgresql://skh:skh_dev_password@localhost:5433/skh_dev');
process.on('SIGINT', async () => { await pg.stop(); process.exit(0); });
