# PROJECT_STATE

_Last updated: 2026-12-05_

## Last verified build status
- Prisma schema valid; initial migration `20261205131922_init` applied on local PostgreSQL 17 (UTF-8).
- `apps/api` typecheck clean. Unit tests: api 18/18, validation 10/10, i18n 2/2.
- E2E smoke (`tests/e2e/smoke.mjs`) against live API + DB: 24/24 pass (auth, RBAC, IDOR checks, Workflow A, Workflow B check-in path).

## Implemented
- Monorepo foundation, shared packages (config/RBAC catalogue, validation, i18n si/en, types).
- Full data model for all domains (schema.prisma) — only some have services yet.
- API: auth (login by email/phone/student ID, argon2id, lockout, refresh rotation with reuse detection,
  role switching, session list/revoke, logout-all, password reset/change, TOTP MFA), RBAC guard,
  object-level AccessService, audit log, transactional outbox, document sequences, health endpoints, admin CLI.
- Students: public application, staff registration, duplicate detection, approval (student number, verified
  guardian, student/parent logins + invitation tokens), rejection, status changes, enrolment with capacity/waitlist.
- Attendance: signed short-lived digital QR + opaque card QR, session open/close, scan with idempotency,
  advisory-lock serialisation, late/early rules, offline batch sync with delayed/review flags, corrections,
  finalisation (absent / missing check-out), roster, student history.

## Current task / next recommended
1. `apps/worker`: outbox processor → notifications (in-app/SMS/email/push adapters with sandbox mode), invitation & reset messages.
2. Academics/classes/schedules API + session generation from recurring schedules, conflict detection.
3. `apps/web` Next.js: public site, login, student/parent/teacher/admin portals with next-intl.
4. Finance (invoices, payments, PayHere adapter + webhook verification, receipts), subscriptions & entitlements.
5. Courses/LMS + signed video URLs; exams; assignments; certificates; Zoom; reports; CMS; settings.
6. Mobile (Expo) incl. staff scanner with encrypted offline queue.
7. Docker/compose, nginx, CI workflows, deployment docs.

## Known issues / notes
- No Docker on the dev machine; `scripts/devdb` runs embedded PostgreSQL. It MUST create UTF-8 DBs (Windows default WIN1252 breaks Sinhala).
- Redis/BullMQ not yet wired; outbox events accumulate until the worker exists.
- Invitation/reset tokens are placed in outbox payloads for the worker to deliver; worker must not log them.

## Required environment
See `.env.example`. Production requires fresh JWT_SECRET, APP_ENCRYPTION_KEY (32-byte base64), QR_SIGNING_SECRET.
