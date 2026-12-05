# Shipsara Knowledge Hub — Agent Rules

Full product specification: `Agent.md`. Current progress: `PROJECT_STATE.md` (read it first, then inspect the repo).

## Architecture
- pnpm + Turborepo monorepo, modular monolith.
- `apps/api` NestJS REST (`/api/v1`, Swagger at `/api/docs` in non-production).
- `apps/web` Next.js App Router (public site + role portals), `apps/mobile` Expo, `apps/worker` outbox/BullMQ worker.
- `packages/database` Prisma schema + migrations + seed. `packages/config` permission catalogue & role grants.
  `packages/validation` Zod schemas, LK phone + money helpers. `packages/i18n` Sinhala/English messages. `packages/types` API contracts.

## Non-negotiable conventions
- Money: integer minor units (cents, LKR). Never floats.
- Timestamps UTC in DB; display in Asia/Colombo.
- Every endpoint is authenticated unless `@Public()`. Use `@RequirePermissions()` AND object-level checks
  via `AccessService.assertStudent/assertClass` for anything touching a student or class (IDOR boundary).
- Branch scope: `auth.branchIds === null` means institute-wide.
- Side effects (SMS/email/push) go through `emit()` into `OutboxEvent` inside the same transaction. Never call providers inline.
- Attendance events are append-only; corrections append a CORRECTION event and update the summary.
- Sensitive actions call `audit()`; `redact()` strips secrets.
- Integration secrets: encrypted with `encrypt()` (AES-256-GCM, `APP_ENCRYPTION_KEY`), never returned to clients.
- User-facing strings: add to BOTH `packages/i18n/src/en.ts` and `si.ts` (test enforces key parity). Use natural Sinhala.
- Never fabricate testimonials, qualifications, accreditation, or external integration success.

## Commands (Windows PowerShell or bash)
```
pnpm install
node scripts/devdb/start.mjs          # local PostgreSQL on :5433 if no Docker (keep running)
pnpm db:deploy && pnpm db:seed        # migrations + roles + fictional dev data
cd apps/api && node --env-file=.env -r ts-node/register/transpile-only src/main.ts
node tests/e2e/smoke.mjs              # E2E against running API
pnpm -r test                          # unit tests
```
Dev accounts (non-production only), password `Shipsara@2026`: superadmin@, admin@, manager@, accountant@,
reception@, scanner@, teacher@, parent@ `dev.skh.local`; student login `SKH-2026-000001`.
