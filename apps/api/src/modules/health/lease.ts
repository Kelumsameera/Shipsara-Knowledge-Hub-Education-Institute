import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@skh/database';

/**
 * Runs `fn` only if no other API instance holds the named lease, and returns null when it was busy.
 * The lease is a SystemSetting row with an owner and an expiry, not a PostgreSQL session lock: those belong to
 * one pooled connection, so the unlock can run on another one and leave the lock held. It is renewed while `fn`
 * runs and expires by itself if the process dies. The database clock decides, so host clocks do not matter.
 */
export async function withLease<T>(db: PrismaClient, key: string, fn: () => Promise<T>, ttlMs = 180_000): Promise<{ result: T } | null> {
  const owner = randomUUID();
  const won = await db.$queryRaw<{ key: string }[]>`
    INSERT INTO "SystemSetting" (key, value, "updatedAt")
    VALUES (${key}, jsonb_build_object('owner', ${owner}::text, 'expiresAt', extract(epoch FROM clock_timestamp()) * 1000 + ${ttlMs}::int), now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, "updatedAt" = now()
    WHERE COALESCE(("SystemSetting".value->>'expiresAt')::numeric, 0) < extract(epoch FROM clock_timestamp()) * 1000
    RETURNING key`;
  if (!won.length) return null;
  const renew = setInterval(() => {
    void db.$executeRaw`
      UPDATE "SystemSetting" SET value = jsonb_build_object('owner', ${owner}::text, 'expiresAt', extract(epoch FROM clock_timestamp()) * 1000 + ${ttlMs}::int), "updatedAt" = now()
      WHERE key = ${key} AND value->>'owner' = ${owner}`.catch(() => undefined);
  }, ttlMs / 3);
  renew.unref();
  try {
    return { result: await fn() };
  } finally {
    clearInterval(renew);
    // Only the owner may release it. If this fails the lease simply runs out.
    await db.$executeRaw`DELETE FROM "SystemSetting" WHERE key = ${key} AND value->>'owner' = ${owner}`.catch(() => undefined);
  }
}
