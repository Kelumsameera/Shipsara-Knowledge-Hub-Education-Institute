# Database

> **සිංහල සාරාංශය:** PostgreSQL (UTF-8) සහ Prisma භාවිතා කරයි. මුදල් සෑම විටම ශත ලෙස පූර්ණ සංඛ්‍යා වලින්, වේලාවන් UTC ලෙස ගබඩා කර ශ්‍රී ලංකා වේලාවෙන් පෙන්වයි.

- Schema: `packages/database/prisma/schema.prisma`. Model list: [generated/database-models.md](generated/database-models.md).
- Migrations: `packages/database/prisma/migrations`, forward-only. Apply with `pnpm db:deploy`; take a backup first in production.
- Seed: `pnpm db:seed` creates roles and permissions (and fictional dev data outside production). Re-run it after adding a permission (e.g. `docs.manage`).
- Conventions: money in integer minor units (LKR cents); timestamps UTC, displayed in Asia/Colombo; attendance events are append-only (corrections append a `CORRECTION` event); integration secrets encrypted with AES-256-GCM (`APP_ENCRYPTION_KEY`).
- Database must be created with UTF-8 encoding for Sinhala text.
