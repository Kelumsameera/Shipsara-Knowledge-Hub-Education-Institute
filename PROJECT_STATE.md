# PROJECT_STATE

_Last updated: 2026-12-05_

## Last verified build status
- Migrations: init, notification_delivery, payment_student_fk — applied on local PostgreSQL (UTF-8 `skh_dev`, :5433).
- Typecheck clean: api, worker, web. Unit tests: api 25, worker 6, validation 10, i18n 2.
- E2E (live API + worker + DB): smoke 24, academics 31, notifications 20, finance 33, lms 26 — all pass.
- Production builds verified: API (`dist/main.js` starts and serves), worker, Next (36 routes).
- Docker/compose/nginx/CI files are written but NOT yet executed (no Docker on dev machine; repo not pushed).

## Implemented
- Foundation: monorepo, RBAC catalogue, validation, i18n si/en (parity test), full Prisma data model.
- Auth: login by email/phone/student ID, argon2id, lockout, refresh rotation, role switching, MFA, reset, invitations (single-use, 7-day, re-invite revokes).
- Students: applications, approval, guardians, enrolment with capacity/waitlist.
- Attendance: signed QR, scan, offline sync, corrections, finalisation, live board, class report.
- Worker (`apps/worker`): Postgres-backed outbox queue (no Redis needed), SMS (Notify.lk) / SMTP / Expo push adapters with labelled DEV adapters, locale templates, quiet hours, preferences, retries, class reminders, session generation.
- Academics: reference CRUD, classes, teachers, schedules with clash detection, session generation, cancel/reschedule/substitute, timetables.
- Web (`apps/web`, Next.js 15): Sipsara branding, public site + CMS pages, 4-step registration, login/reset/invite, student, parent, teacher portals, scanner (camera + encrypted offline queue), admin dashboard/admissions/students/classes/attendance/notifications/pages.
- Finance: invoices (manual + monthly per enrolment), cash/card/bank payments with locked allocation and receipts, bank-transfer verification by a second user, PayHere checkout + signed notify (amount/currency/replay checks), refunds with separation of duties, packages, discounts, subscriptions → course entitlements, grace/expiry in worker; fee pages, printable receipts, admin finance screen.
- LMS: course authoring (teachers own courses), private video storage with 15-min viewer-bound signed Range streaming, entitlement/preview/release/sequential gating, progress + resume, auto completion certificate, public /verify page.
- Infrastructure: `infrastructure/docker/Dockerfile` (api/worker/web/migrate targets), `docker-compose.yml`, nginx, `.github/workflows/ci.yml`, `docs/DEPLOYMENT.md`. Fonts self-hosted.
- `node scripts/dev.mjs` (or `pnpm dev:all`): starts DB (if :5433 free), migrates, runs API, worker and web.

## Next recommended
1. Zoom integration (meeting create per online session, join links gated by enrolment/entitlement, attendance from Zoom reports) — dev adapter until credentials exist.
2. Exams/results/assignments/progress reports (schema exists; no API yet).
3. Admin screens: settings, roles & permissions, users, audit log viewer, package/discount management UI.
4. Expo mobile app (student/parent + staff scanner with encrypted offline queue).
5. Run docker compose and CI for real; fix anything they surface.

## Known issues / notes
- No Docker on dev machine; never delete the embedded Postgres data dir or force-kill shared Postgres.
- `apps/api/.env` holds LOCAL TEST PayHere values (not a real merchant) used by tests/e2e/finance.mjs.
- Uploaded videos live in `storage/` (gitignored).
- Without SMS/email credentials, deliveries are recorded as DEV_LOGGED — nothing is sent externally.
