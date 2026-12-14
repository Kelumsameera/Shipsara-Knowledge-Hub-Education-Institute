# Sipsara Knowledge Hub

Sipsara Knowledge Hub is a bilingual Sinhala and English education-institute platform for physical, online, and recorded learning programs.

> **Status:** Active development. See [PROJECT_STATE.md](PROJECT_STATE.md) for the current implementation state and verified limitations.

## Highlights

- Public Sinhala and English website with course catalogue and institute information
- Role-based portals for administrators, staff, teachers, students, parents, and support users
- Admissions, student enrolment, classes, schedules, timetables, examinations, assignments, and results
- QR attendance with audited corrections and mobile staff scanning
- Course packages, subscriptions, invoices, payments, refunds, certificates, documents, and private media metadata
- Notifications, support requests, audit logs, background workers, and responsive web/mobile workflows

## Screenshots

### Public website

![Sipsara Knowledge Hub homepage](docs/screenshots/public-homepage.png)

### Course catalogue

![Sipsara Knowledge Hub course catalogue](docs/screenshots/course-catalogue.png)

### Mobile-width previews

![Sipsara Knowledge Hub homepage mobile preview](docs/screenshots/mobile/homepage-mobile.png)
![Sipsara Knowledge Hub course catalogue mobile preview](docs/screenshots/mobile/course-catalogue-mobile.png)

## Technology

- **Web:** Next.js App Router, React, TypeScript
- **API:** NestJS REST API under `/api/v1`
- **Mobile:** Expo and React Native
- **Worker:** Node.js outbox and BullMQ worker
- **Database:** PostgreSQL with Prisma migrations
- **Queues:** Redis and BullMQ
- **Monorepo:** pnpm workspaces and Turborepo
- **Shared packages:** validation, permissions, translations, API contracts, and database access

## Repository layout

```text
apps/api       NestJS backend API
apps/web       Next.js public site and role portals
apps/mobile    Expo mobile application
apps/worker    Background jobs and outbox processing
packages/      Database, config, i18n, types, and validation packages
scripts/       Local database, development, and E2E utilities
docs/          Public documentation and screenshots
```

## Requirements

- Node.js 22 or later
- pnpm 11
- PostgreSQL 17
- Redis
- Docker Desktop is optional; Windows users can use the included PostgreSQL helper

## Quick start

```powershell
pnpm install
node scripts/devdb/start.mjs
pnpm db:deploy
pnpm db:seed
pnpm dev:all
```

The web application is normally available at `http://localhost:3000`. The API commonly runs at `http://localhost:4000`; Swagger is available at `/api/docs` outside production.

Copy `.env.example` to a local environment file and replace development placeholders. Never commit `.env` or `.env.local`.

The optional demo seed creates fictional records and must never run against shared, staging, or production databases:

```powershell
pnpm db:seed:demo
```

## Administrator setup

Create an administrator interactively so the password remains private:

```powershell
pnpm admin:create -- --email <email> --name "<name>"
```

Then open `http://localhost:3000/login` and configure institute settings, branches, academic structure, attendance rules, finance defaults, security policy, and integrations.

## Useful commands

```powershell
pnpm dev:all
pnpm build
pnpm lint
pnpm typecheck
pnpm -r test
pnpm check:i18n
pnpm --filter @skh/web build
```

## End-to-end tests

E2E tests must use an isolated PostgreSQL database. Do not point `TEST_DATABASE_URL` at the application, shared, or production database.

```powershell
$env:TEST_DATABASE_URL = "postgresql://<test-user>:<password>@localhost:5433/skh_test"
pnpm test:e2e smoke
```

The test runner creates a unique database, applies migrations, starts isolated API and worker processes, loads fixtures, and removes the run database when complete. Selected suites can be run with `pnpm test:e2e smoke academics`.

## Mobile development

```powershell
cd apps/mobile
$env:EXPO_PUBLIC_API_URL = 'http://<host-reachable-from-device>:4000/api/v1'
pnpm start
```

Use `pnpm android` or `pnpm ios` when the matching emulator and native toolchain are installed. The mobile app includes student/parent views, staff QR scanning, push-token registration, and an offline attendance queue.

## Render API deployment

The repository includes [`render.yaml`](render.yaml) for the production API service. In Render, choose **New > Blueprint**, connect this GitHub repository, and select the `main` branch. Render will use the Blueprint to build and health-check the NestJS API.

Set the `DATABASE_URL`, `WEB_ORIGIN`, `API_PUBLIC_URL`, and `APP_ENCRYPTION_KEY` values in Render's environment settings. Add provider credentials only through Render's encrypted environment settings. Do not place secrets in `render.yaml` or commit them to Git.

The API health endpoint is `/api/v1/health/live`. Run database migrations as a controlled release step before directing production traffic; do not run demo seeds in Render.

## Production deployment

Use separate production credentials and environment variables for the web, API, worker, database, Redis, storage, and third-party providers. Configure HTTPS, secure CORS origins, encrypted private storage, strong application secrets, and a reachable `API_PUBLIC_URL`.

Apply Prisma migrations with the production migration command. Create the first administrator interactively, then verify authentication, authorization, attendance, finance, notifications, document workflows, Sinhala/English content, and persistence after restart.

Docker, Docker Compose, Nginx, and CI configuration are included. Live PayHere, SMS, SMTP, push notifications, Zoom, signed Android builds, and backup restoration require verification in the target environment.

## Security and data handling

- Never commit environment files, database URLs, API keys, passwords, private keys, or provider credentials.
- Never expose server credentials through `NEXT_PUBLIC_*` variables.
- Keep local, test, staging, and production databases separate.
- Never run demo seeds against cloud or production databases.
- Financial amounts use integer minor units; attendance corrections are audited.
- Integration secrets are encrypted and never returned to clients.
- Private student media, documents, generated financial files, backups, and database dumps are not repository assets.

## Project documentation

- [AGENTS.md](AGENTS.md) - development rules and architecture conventions
- [CLAUDE.md](CLAUDE.md) - coding-agent guidance
- [PROJECT_STATE.md](PROJECT_STATE.md) - implementation state and verification notes
- [Agent.md](Agent.md) - product specification

## Branding and licensing

This repository contains Sipsara Knowledge Hub application code and official branding assets. Confirm the applicable project and asset licensing terms before redistribution or commercial deployment.

## December 2026 verification

[Audit](docs/AUDIT_REPORT.md) · [Tests](docs/TEST_REPORT.md) · [Architecture](docs/SYSTEM_ARCHITECTURE.md) · [Release gates](docs/DEPLOYMENT_GUIDE.md)

[Admin](docs/ADMIN_GUIDE.md) · [Teacher](docs/TEACHER_GUIDE.md) · [Student](docs/STUDENT_GUIDE.md) · [Parent](docs/PARENT_GUIDE.md)
