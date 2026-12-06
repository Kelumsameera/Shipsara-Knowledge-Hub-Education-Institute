# Sipsara Knowledge Hub Education Institute

Learning and institute management platform (physical, online and recorded classes; attendance; finance; exams) with Sinhala and English interfaces.

## Screenshots

Public Sinhala/English homepage:

![Sipsara Knowledge Hub homepage](docs/screenshots/public-homepage.png)

Course catalogue:

![Sipsara Knowledge Hub course catalogue](docs/screenshots/course-catalogue.png)

Mobile-width previews:

![Sipsara Knowledge Hub homepage mobile preview](docs/screenshots/mobile/homepage-mobile.png)
![Sipsara Knowledge Hub course catalogue mobile preview](docs/screenshots/mobile/course-catalogue-mobile.png)

**Status:** in active development — see [PROJECT_STATE.md](PROJECT_STATE.md). Setup and conventions: [AGENTS.md](AGENTS.md).

## Administrator access

Open http://localhost:3000/login after the administrator account has been created. For a real deployment, run `pnpm admin:create -- --email <email> --name "<name>"` in an interactive local terminal, enter the password privately, and do not run the demo seed.

## Local setup

Requirements: Node.js 22, pnpm 11, PostgreSQL 17, and Redis. On Windows, the repository includes a local PostgreSQL helper; Docker can be used instead.

```powershell
pnpm install
node scripts/devdb/start.mjs
pnpm db:deploy
pnpm db:seed                 # essential roles and permissions
# pnpm db:seed:demo           # optional fictional records for development
pnpm dev:all                 # API, worker, and web
```

Useful individual commands:

```powershell
pnpm --filter @skh/api admin:create
pnpm --filter @skh/api typecheck
pnpm --filter @skh/web typecheck
pnpm -r test
pnpm --filter @skh/web build
pnpm test:e2e smoke
```

The API serves REST endpoints under `/api/v1` and Swagger documentation at `/api/docs` when not running in production. Configure the API and web origins in `.env`; copy `.env.example` and replace every development secret before using a non-development environment.

For E2E tests, set `TEST_DATABASE_URL` to a loopback PostgreSQL connection using the `/skh_test` database namespace. The test account needs permission to create databases. `pnpm test:e2e` creates a uniquely named database, applies migrations and fixtures, starts separate API and worker processes, and removes the run database when finished. Pass suite names such as `smoke academics` to run a subset. The application database is excluded from this workflow.

## Mobile development

```powershell
cd apps/mobile
$env:EXPO_PUBLIC_API_URL = 'http://<host-reachable-from-device>:4000/api/v1'
pnpm start
```

Use `pnpm android` or `pnpm ios` from `apps/mobile` when the matching emulator/toolchain is installed. The Expo app includes student/parent views, staff QR scanning, push-token registration, and an offline attendance queue. An Android APK is not included: producing one requires an Android SDK/build environment and signing configuration.

## Administrator quick guide

1. Create a production administrator with `pnpm --filter @skh/api admin:create`, then sign in at `/login`.
2. Configure institute contact, branding, academic ID format, finance defaults, attendance rules, quiet hours, security policy, and integrations under `/settings`.
3. Create branches, academic years, grades, subjects, classrooms, and classes before enrolling students.
4. Use Admissions to approve applicants, then enroll approved students into classes. Student ID cards and opaque QR credentials are available under Student ID cards.
5. Use Attendance or the mobile Scan Attendance workflow for check-in/check-out. Corrections are audited and attendance events remain append-only.
6. Configure course packages and subscriptions before granting recorded-course access. Finance staff can issue invoices, record/verify payments, manage refunds, and export scoped reports.
7. Teachers manage assignments, exams, courses, announcements, and marking from their role workspace. Results are visible to students and parents only after publication.
8. Use Support for authenticated help requests and branch-scoped assignment to support agents. Audit logs and backups are restricted to their respective permissions.

## Deployment and verification limits

The repository includes Docker, compose, nginx, and CI configuration. Before production, use unique strong secrets, HTTPS, a reachable `API_PUBLIC_URL`, a managed PostgreSQL/Redis setup, encrypted private storage, and real provider credentials. SMS, SMTP, push, Zoom, and PayHere adapters report their actual configured/connection state; development adapters never claim to have delivered messages or created a live meeting. PayHere live checkout, real `pg_dump` backup round-trips, device/emulator behavior, and signed Android artifacts require environment-specific verification and are not claimed as completed here.

For the complete implementation state and the latest verified commands, see [PROJECT_STATE.md](PROJECT_STATE.md).
