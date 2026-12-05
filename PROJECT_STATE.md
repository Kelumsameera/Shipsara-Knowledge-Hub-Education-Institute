# PROJECT_STATE

_Last updated: 2026-12-05_

## Last verified build status
- Migrations `20261205131922_init`, `20261205133917_notification_delivery` applied on local PostgreSQL (UTF-8 `skh_dev`, port 5433).
- Typecheck clean: api, worker, web. Unit tests: api 25, worker 6, validation 10, i18n 2 — all pass.
- E2E against live API + DB + worker: smoke 24/24, notifications 20/20, academics 31/31.
- Web: all public and portal routes return 200 in `next dev`; home page reviewed by screenshot.

## Implemented
- Foundation: monorepo, RBAC catalogue, validation, i18n si/en (parity test), full Prisma data model.
- Auth: login by email/phone/student ID, argon2id, lockout, refresh rotation, role switching, MFA, reset, invitations (single-use, 7-day, re-invite revokes).
- Students: applications, approval, guardians, enrolment with capacity/waitlist.
- Attendance: signed QR, scan, offline sync, corrections, finalisation, live board, class report.
- Worker (`apps/worker`): Postgres-backed outbox queue (no Redis needed), SMS (Notify.lk) / SMTP / Expo push adapters with labelled DEV adapters, locale templates, quiet hours, preferences, retries, class reminders, session generation.
- Academics: reference CRUD, classes, teachers, schedules with clash detection, session generation, cancel/reschedule/substitute, timetables.
- Web (`apps/web`, Next.js 15): Sipsara branding, public site + CMS pages, 4-step registration, login/reset/invite, student, parent, teacher portals, scanner (camera + encrypted offline queue), admin dashboard/admissions/students/classes/attendance/notifications/pages.
- `node scripts/dev.mjs` (or `pnpm dev:all`): starts DB (if :5433 free), migrates, runs API, worker and web.

## Next recommended
1. Finance: packages/subscriptions, invoices, payments, PayHere sandbox adapter + webhook signature check, receipts, refunds.
2. LMS (courses, signed video URLs, progress, quizzes, certificates); Zoom adapter.
3. Exams/results/assignments/progress reports.
4. Admin: settings, roles, users, audit log screens.
5. Expo mobile app; Docker/compose, nginx, GitHub Actions, deployment docs.

## Known issues / notes
- No Docker on dev machine; never delete the embedded Postgres data dir or force-kill shared Postgres.
- Without SMS/email credentials, deliveries are recorded as DEV_LOGGED — nothing is sent externally.
