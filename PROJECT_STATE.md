# PROJECT_STATE

_Last updated: 2026-12-06_

## Last verified build status
- Migrations: init, notification_delivery, payment_student_fk — applied on local PostgreSQL (UTF-8 `skh_dev`, :5433).
- Typecheck clean: api, worker, web. Unit tests: api 25, worker 6, validation 10, i18n 2.
- E2E (live API + worker + DB): smoke 24, academics 31, notifications 20, finance 33, lms 26, zoom 29, exams 49, assignments 29.
  Last run 2026-12-06: all pass except notifications 'live monitor' (seeded session fell on the previous Colombo day after midnight; passes after re-seed on the new day).
- Notifications E2E needs `WORKER_LOG=<worker stdout file>`.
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
- Zoom: S2S OAuth meetings per online session (dev adapter), gated join, webhook attendance, recordings. Web pages for student/parent/teacher/admin.
- Exams API: question bank, online attempts with server deadline, autosave, no answer leakage, marking → approve → publish, physical marks, accommodations.
- Assignments API: allocation, private uploads (MIME + signature check), drafts, deadlines, resubmission history, marking, publication, notifications.
- App shell (all portals): collapsible grouped sidebar (Lucide icons, permission-filtered, unbuilt modules marked "Soon"), mobile drawer, sticky header with breadcrumbs, Ctrl/Cmd+K command palette + scoped global search (`GET /search`), notification popover (real unread count, 60 s polling), profile menu with role switch.
- Themes: light, dark, system, royal, midnight, emerald, graphite via semantic CSS tokens on `<html data-theme>`; server-rendered from the `skh_ui` cookie (no flash); account-level `UserPreference` table (migration 20261206090000) with `GET/PUT /me/preferences`, reset, and institute defaults `PUT /admin/ui-defaults` (settings.manage).
- Admin dashboard: KPIs, charts (Recharts, lazy-loaded) and widgets from `GET /admin/dashboard` — all database-backed, branch-scoped; finance only for finance.read; month-on-month change shown only where two real months exist.
- Settings workspace: profile, security (change password, signed-in devices, sign out), appearance (themes, accent, sidebar, density, text size, radius, reduced motion). Institute settings sections are listed but marked not built.
- Auth UI: branded login/registration (photo background, logo, gold-edged card), compact two-column registration, mobile layout.
- Infrastructure: `infrastructure/docker/Dockerfile` (api/worker/web/migrate targets), `docker-compose.yml`, nginx, `.github/workflows/ci.yml`, `docs/DEPLOYMENT.md`. Fonts self-hosted.
- `node scripts/dev.mjs` (or `pnpm dev:all`): starts DB (if :5433 free), migrates, runs API, worker and web.

## Next recommended (exact next task first)
0. Shared DataTable (server pagination, sort, filters, column visibility, export) and form/dialog kit; apply to students, admissions, classes, finance, notifications. Then build the modules marked "Soon" in the sidebar.
1. Exam web UI: /student/exams list, /exam/[attemptId] taking page (countdown from serverNow/deadlineAt, autosave + local retry queue), results pages; teacher exam/question-bank/marking UI; admin approve/publish.
2. Assignments web UI (student submit/upload, teacher create/mark/publish).
3. Marks/credits/progress: endpoints, dashboards with charts, printable si/en progress report.
4. Admin: users & roles, settings, integrations (masked secrets, test send, production credential guard), audit log viewer.
5. Reports (PDF/CSV/Excel), Expo mobile app, security review, run Docker/CI for real.

## Known issues / notes
- E2E `zoom` and notifications 'live monitor' are time-dependent: they fail while the seeded "today" session (created at the hour `db:seed` last ran, 2 h long) overlaps "now", because the test schedules the shared Sample Teacher at now+5 min. They pass outside that window.
- Web production build can run beside the dev server with `NEXT_DIST_DIR=.next-build npx next build`.
- No Docker on dev machine; never delete the embedded Postgres data dir or force-kill shared Postgres.
- `apps/api/.env` holds LOCAL TEST PayHere values (not a real merchant) used by tests/e2e/finance.mjs.
- Uploaded videos live in `storage/` (gitignored).
- Without SMS/email credentials, deliveries are recorded as DEV_LOGGED — nothing is sent externally.
