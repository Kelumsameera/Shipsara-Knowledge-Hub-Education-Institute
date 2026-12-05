# PROJECT_STATE

Last updated: 2026-12-06

## Last verified build status

- Migrations applied on local PostgreSQL (UTF-8 `skh_dev`, :5433), latest `20261206120000_user_photo`.
- Typecheck clean: api, worker, web. Unit tests: api 25, worker 10, validation 10, i18n 2. `pnpm check:i18n` passes.
- E2E (live API + worker + DB, `WORKER_LOG=<worker stdout>`), 2026-12-06, all pass:
  smoke 24, academics 31, notifications 20, finance 33, lms 26, zoom 29, exams 49, assignments 29, admin 30,
  announcements 15, settings 24, profile 24, branches 14, stream 7, attendance-history 14, backup 6.
- Tests use test-owned fixtures (`tests/e2e/_fixtures.mjs`); none depend on the seeded schedule or time of day.
- Production builds last verified before the DataTable work (API, worker, Next). Re-run before handover.
- Docker/compose/nginx/CI files are written but NOT executed (no Docker on dev machine; repo not pushed).

## Implemented

- Foundation: monorepo, RBAC catalogue (`packages/config`), validation, i18n si/en (parity test), Prisma data model.
- Auth: login by email/phone/student ID, argon2id, lockout, refresh rotation, role switching, MFA (admin MFA policy setting), reset, invitations.
- Profile (`/settings/profile`, `auth/profile`): name, photo (signature-checked, private), email/phone change by 6-digit code sent only to the NEW address, 5-attempt lock, CONTACT_IN_USE takeover guard, other sessions revoked, audited.
- Branch selector (top bar): `x-branch` header can only NARROW the signed scope (guard in `common/core.ts`); `/auth/me` returns allowed branches.
- Notifications: outbox worker, SMS/SMTP/push adapters (configured from encrypted integrations), quiet hours setting; live bell via SSE `GET /notifications/stream` (per-user registry, closes at token expiry) with 60 s polling fallback.
- Students, guardians, enrolment; attendance (signed QR, offline sync, finalisation, live board); attendance history `/admin/attendance/history` with audited corrections and append-only trail `/admin/attendance/corrections`.
- Academics: reference data pages, classes, schedules with clash detection, week timetable `/admin/timetable` (cancel/move session).
- Finance, LMS (signed video streaming, certificates verify page), Zoom, exams + question bank + taking/marking/publishing UI, assignments UI, announcements + SMS/email delivery logs.
- Admin: users (invite, suspend, roles with escalation guards), roles, audit viewer, parents, teachers; shared DataTable/Crud/Dialog/Toast kit.
- Settings: typed institute settings (contact, branding, attendance grace, quiet hours, ID format, security), integrations (encrypted, masked, real connection tests, production placeholder guard; super admin only).
- Backups `/admin/backup` (super admin, `backups.manage`): real `pg_dump` only (refuses honestly if missing), AES-256-GCM `.skhbak`, offline `scripts/backup/restore.mjs`; Docker API image installs postgresql-client-17 (untested build).
- App shell, seven themes, dashboard, public site, auth UI, infrastructure files, `node scripts/dev.mjs`.

## Next recommended (exact next task first)

1. Remaining sidebar "Soon" modules: ID cards, resources, subscriptions (admin view), certificates (admin issue/revoke), media, homepage, SEO.
2. Expo mobile app (`apps/mobile`): secure token storage, student/parent home, QR, notifications.
3. Verification at 360/390/768/1024/1366/1440/1920 in all seven themes; fix defects.
4. Production builds (`NEXT_DIST_DIR=.next-build`), security review, final handover report.

## Known issues / notes

- Backup create/download round-trip with a real `pg_dump` is NOT exercised locally (no pg_dump on this machine); format verified with a synthetic archive through `restore.mjs`.
- Web production build can run beside the dev server with `NEXT_DIST_DIR=.next-build npx next build` (restore tsconfig.json/next-env.d.ts afterwards).
- Never delete the embedded Postgres data dir or force-kill shared Postgres.
- `apps/api/.env` holds LOCAL TEST PayHere values (not a real merchant) used by tests/e2e/finance.mjs.
- Without SMS/email credentials, deliveries are recorded as DEV_LOGGED — nothing is sent externally.
- E2E runs leave test-owned classes/sessions (prefixes NT-, ZM-, AH-) in the dev database; they are fictional.
