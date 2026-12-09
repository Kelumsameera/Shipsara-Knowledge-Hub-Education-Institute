// Backfill DocumentAsset.data for legacy rows whose bytes were stored only on an
// ephemeral disk. Copies bytes ONLY from a durable row with the same name and exact
// byte size, and ONLY into rows where data IS NULL. Never touches templates/versions.
// Usage (from packages/database): node --env-file=../../.env ../../scripts/repair/backfill-asset-bytes.cjs [--apply]
const { PrismaClient } = require(require('node:path').join(process.cwd(), 'node_modules/@prisma/client'));
const apply = process.argv.includes('--apply');
const db = new PrismaClient();
(async () => {
  const legacy = await db.documentAsset.findMany({ where: { data: null }, select: { id: true, name: true, size: true } });
  for (const row of legacy) {
    const twins = await db.documentAsset.findMany({ where: { data: { not: null }, name: row.name, size: row.size, deletedAt: null }, select: { id: true, data: true } });
    const source = twins.find((t) => t.data && t.data.length === row.size);
    if (!source) { console.log(`skip ${row.id} ${row.name}: no durable twin`); continue; }
    console.log(`${apply ? 'fill' : 'would fill'} ${row.id} ${row.name} <- ${source.id}`);
    if (apply) await db.documentAsset.updateMany({ where: { id: row.id, data: null }, data: { data: source.data } });
  }
  await db.$disconnect();
})();
