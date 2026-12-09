# PROJECT_STATE

## 2026-12-09 (storage production readiness)

- Object storage is an integration (Admin → Settings → Integrations → Object storage): providers r2 / b2 / s3, keys AES-GCM encrypted, masked; env `S3_*` remains a fallback. `common/storage.ts` resolves it; uploads and backup copies require the CURRENT settings to have passed the connection test (fingerprint match), otherwise `VIDEO_STORAGE_NOT_CONFIGURED`.
- Connection test steps: write, read, range, signed range, private (anonymous refused), multipart via presigned part, CORS preflight from WEB_ORIGIN, delete. `/admin/storage` (status, usage, counts) and `/admin/storage/cleanup`; hourly sweep (stale uploads > 48 h, unreferenced `videos/` objects > 24 h, health-check leftovers). System health shows objectStorage.
- Storage security verified against a real signature-checking S3 server: MinIO built from source (`C:/Users/samee/tools/minio/minio.exe`; dl.min.io binaries are gone, HTTP 410). Start: `MINIO_ROOT_USER=<k> MINIO_ROOT_PASSWORD=<s> minio.exe server ./data --address 127.0.0.1:9000`, create bucket `skh-e2e`, then run E2E with `E2E_S3_ENDPOINT=http://127.0.0.1:9000 E2E_S3_ACCESS_KEY=<k> E2E_S3_SECRET_KEY=<s> PG_BIN=C:/Users/samee/tools/pgsql/bin`. Use MinIO, not moto (moto does not validate signatures). Full run: 22/22 suites, 0 failures.
- Connection test now also requires the provider to refuse a tampered presigned link (`signature`) and an expired one (`expiry`).
- Local tools: PostgreSQL 18.7 client binaries at `C:/Users/samee/tools/pgsql/bin` (Neon prod is PG 18.7). Run E2E with `PG_BIN=C:/Users/samee/tools/pgsql/bin` for the real backup + restore drill.
- `scripts/backup/restore-drill.mjs`: decrypts a .skhbak, restores into a NEW local `skh_restore_drill_*` database (UTF-8, refuses non-local targets), re-validates every foreign key, compares row counts with a source, drops the drill DB. Backup suite 20/20 with it (found+fixed: WIN1252 default encoding, CRLF psql output, drop-on-error).
- Storage suite 34/35 (configuration-change invalidation, masked secrets, endpoint validation, access control, multipart/resume/abort, Range). Migration 20261216090000 applied to production.

## 2026-12-09 (durable storage pass)

- New `apps/api/src/common/objectStore.ts`: S3-compatible private storage (R2/B2/S3/MinIO) from server env only; `objectStoreInfo()` exposes host/bucket, never keys. See `docs/object-storage.md` (Cloudflare R2 free tier recommended; nothing purchased).
- Videos: resumable direct multipart uploads (`POST /lessons/:id/video/uploads`, `POST /video-uploads/:id/parts`, `/complete`, `DELETE`), presigned 1 h part URLs, completion trusts only the store's part list and checks size, stale uploads aborted after 48 h. Playback: signed stream link → 2-min presigned GET (Range served by the store). Legacy disk upload kept for local dev; refused on hosted servers. Migration `20261216090000_video_object_storage` (additive).
- Web: `lib/videoUpload.ts` (3 parallel parts, retries, progress bar, pause, resume by choosing the same file).
- Backups: SHA-256 recorded, copied to the bucket and confirmed, retention (`BACKUP_RETENTION_COUNT`, default 14), server copies pruned to 3 once stored remotely, `POST /admin/backups/:id/verify` (full decrypt + GCM tag + pg_dump header, no plaintext on disk), download falls back to presigned remote URL. Restore remains operator-only (`scripts/backup/restore.mjs`).
- Tests: unit `object-storage.test.ts`; E2E `storage` suite (needs local `moto_server -p 5055` + `E2E_S3_ENDPOINT`), backup suite extended (verify/remote run where pg_dump exists — not installed on this machine).
- Render worker finding: live API sleeps and reports NODE_ENV=development although render.yaml says `plan: starter` + `NODE_ENV=production` → the blueprint was never applied; services were created manually on the free plan, which has no background workers. A free external uptime ping of `/api/v1/health/live` every ≤10 min keeps the embedded worker running (one free service fits the 750 h/month allowance).

## 2026-12-09 (verification pass)

- Production (signed-in /health/system): API and worker at d76cc97, DB up, latest migration 20261215090000_teacher_subjects, worker heartbeat fresh while the API is awake. **NODE_ENV reports `development` on Render** (needs dashboard change). SMTP enabled but sandbox; Notify.lk sandbox (keep until Sender ID approval).
- Dedicated Render worker (`render.yaml` type worker): never wrote a heartbeat; cannot be inspected without Render dashboard access. When it runs, the API's embedded worker stands by automatically.
- Live crawl as admin at 360 px, 71 routes: 0 failed requests, 0 broken images, 0 horizontal overflow. Only alert: Settings → Integrations shows a stored SMTP test result "Connection timeout" (direct SMTP from Render; delivery uses the Vercel relay).
- React hook warnings fixed without behaviour change (refs for mount-only loads, stable setResult dep, useMemo for rowKey and branches). ESLint: 0 errors, 0 warnings. No web unit-test harness exists; covered by E2E + live crawl.
- Storage: lesson videos and backups are still on Render local disk. Production has 0 videos. Hosted video uploads now refuse with `VIDEO_STORAGE_NOT_CONFIGURED` (set `DURABLE_VIDEO_DIR=true` only after mounting persistent storage) instead of being lost on redeploy.
- Policy drafts untouched (unpublished).

## 2026-12-09 (final) website, email, lint and worker pass — read first

Live: web https://sipsara-knowledge-hub.vercel.app (`vercel deploy --prod --yes` from repo root); API on Render (auto-deploys `main`, does NOT run migrations — run them from packages/database with the root .env and filter output so the URL never prints; on Neon P1002 lock timeouts set `PRISMA_SCHEMA_DISABLE_ADVISORY_LOCK=1`).

Done this pass:
- Email: all triggers through the outbox (registration received/declined, exam scheduled, invoice issued, fee reminder, subscription active/expiring, recording ready, contact message + acknowledgement, password changed); applicants without accounts via `notifyAddress` (Notification.userId nullable). Critical events dispatched immediately by the API (`sendEventSoon`), so they work while the worker is idle. Admin `/admin/email` dashboard (summary, retry, SMTP test to the configured/own address only).
- Public site: CMS pages with SEO title/description per language + header image (`20261214090000_cms_page_seo`), headings/lists/notes/links rendering, FAQ accordion; new `/contact` and `/teachers`; nav/footer use them. About + FAQ published; Privacy/Terms/Refunds/Safety are complete DRAFTS (unpublished) with `[ADMIN REVIEW]` markers only for institute decisions. Scripts: `scripts/cms-initial-pages.mjs` (create-if-missing), `scripts/cms-policies.mjs` (upgrades a draft only if it is still the untouched first draft).
- Teachers: admin can edit subjects (EN/SI), bio (EN/SI), qualifications, public visibility and upload/remove a photo (DB-stored, `teacher-photos/*`; public photo only when profile is public). Migration `20261215090000_teacher_subjects`.
- Contact form: `POST /public/contact` (Zod, honeypot, 3/min throttle, 10/IP-day and 3/email-day caps) → `ContactMessage` + outbox; admin inbox `/admin/messages` (cms.manage) with mark handled/reopen (audited); ipHash never returned.
- Contact details: one resolver `resolveContact()` in packages/config used by the website, email footer and ID-card data (saved Settings → General values win; institute-supplied defaults fill empty fields; phone and WhatsApp stay separate).
- ESLint 9 flat config (`eslint.config.mjs`): typescript-eslint, react-hooks, Next.js rules; `pnpm lint` at root and in each package; CI already runs it. 0 errors; 5 react-hooks/exhaustive-deps warnings deliberately left (changing them alters effect timing).
- Worker: runs embedded in the API. Root cause of stale heartbeats: the Render API instance spins down when idle (52 s cold start observed), which pauses all in-process jobs. Fixed: standby loops re-check every 2 s so outbox/scheduler run immediately on wake. Truly continuous jobs need an always-on instance (owner decision, paid).

Verified live (commit 6762271): migration `20261215090000_teacher_subjects` applied; policy drafts upgraded (still unpublished); all public routes 200; public teachers API returns `subjects`; live contact form stored one test message ("System Test (please ignore)", from the institute address) and dispatched both emails immediately, but they were DEV_LOGGED because SMTP is still in sandbox; honeypot submission silently dropped. Regression: 21 E2E suites (incl. new `website` 24/24), unit api 57/worker 24/validation 10/i18n 2, ESLint 0 errors, typechecks clean, all builds pass.

Blocked on the owner: SMTP is in sandbox — untick Test mode and enter the Gmail App Password (then send a test from /admin/email), review/publish the 4 policy drafts, confirm phone vs WhatsApp numbers, rotate the Neon password, set NODE_ENV=production on Render (code already treats RENDER=true as deployed), Render always-on plan if continuous background jobs are required, GitHub Actions billing lock (CI does not start).

## 2026-12-09 (latest) storage, security and email pass — read first

- Production migrations applied: `20261211090000_user_photo`, `20261212090000_stored_file` (both additive). No backup was taken first (additive only).
- Durable storage: `StoredFile` (apps/api/src/common/stored.ts) holds assignment attachments, submissions, support attachments, course resources and course images; legacy disk files still served while present. Student photos, user photos and document assets were already in the DB. Lesson videos (≤2 GB) remain on Render disk — needs object storage (owner decision). Course thumbnails uploaded before this were already lost from Render disk: re-upload them.
- Removed `/auth/signup` and `@neon/auth` (bypassed admission approval). zod 4 in API/validation. pnpm-workspace overrides patch postcss and effect. Remaining non-mobile advisory: deepmerge-ts inside Prisma CLI (build-time).
- Email: Render → signed HMAC relay → Vercel Nodemailer already in place (apps/web/app/api/internal/email/*, packages/config/src/mailRelay.ts). Added branded mobile HTML template (logo, gold accent, action button, verified contact footer, tagline) and a PASSWORD_CHANGED security email after change/reset. Not yet emitted at all: applicant registration confirmation and rejection (applicants have no User row; Notification requires userId), exam scheduled, subscription expiry, invoice/fee reminders, contact form.
- Real delivery NOT verified: needs the Gmail App Password saved in Settings → Integrations → Email, then a test send to the owner's own address.
- SECURITY: the production DATABASE_URL was printed once in an agent session; rotate the Neon password. Fix malformed lines 21–28, 38, 55 of local .env.

## 2026-12-09 (later) full audit pass — read first

**HOLD:** local `main` has commit af711e3 (profile photos in DB) NOT pushed. Apply migration `20261211090000_user_photo` to production first (`cd packages/database; set -a; . ../../.env; set +a; npx prisma migrate deploy`), then push. Pushing first breaks `/auth/profile` on Render.

Evidence this pass:
- E2E (isolated DB, all 19 suites): academics 31, admin 30, announcements 15, assignments 29, attendance-history 14, backup 6, branches 14, exams 49, finance 33, lms 26, notifications 20, profile 24, records 31, scan-manual 14, scheduling 32, settings 24, smoke 24, stream 7, zoom 29 — all pass after fixes. Unit: api 57, worker 24, validation 10, i18n 2.
- Live crawl as admin of 71 routes (admin, settings, public): 0 failed API calls, 0 console errors. Mobile overflow audit at 320 px: none.
- Fixed: sitemap/robots/og:image used http://localhost:3000 (SITE_URL now falls back to VERCEL_PROJECT_PRODUCTION_URL); course create ignored isPublished; profile photos lost on every Render deploy (fix held, see HOLD); E2E fixture dependencies (records package, smoke session choice, Zoom test secret in harness).
- Dependencies: criticals (tinypool) and several highs come only from `@neon/auth` used by the orphan `/auth/signup` page (owner-added Neon Auth sign-up that bypasses admissions) — owner to decide removal. Mobile highs are Expo build tooling. API zod 3 advisory (fixed only in zod 4) mitigated by request size limits; upgrade later.
- Other durable-storage gap: lesson videos, resources and support attachments are also on Render local disk (wiped on deploy) — needs object storage (owner decision on provider/cost).


## 2026-12-09 production completion pass (read this first)

Live: web https://sipsara-knowledge-hub.vercel.app (deploy with `vercel deploy --prod --yes` from repo root), API on Render (auto-deploys `main`, does NOT run migrations: run `prisma migrate deploy` from packages/database with the root .env). Latest commits: be06bbd (embedded worker), 8969f75 (footer/contact).

Done and verified live:
- **Background jobs**: production never had a worker heartbeat (the separate Render worker never connected; it is a paid service). The API now runs the same outbox/delivery/scheduler loops (`startEmbeddedWorker` in apps/worker/src/main.ts, started from apps/api/src/main.ts) and stands by while any other process writes a fresh `worker.status` heartbeat. Production shows RUNNING with mode/owner. `EMBEDDED_WORKER=false` disables it (E2E harness sets it).
- **System health** `/admin/system` + `GET /health/system` (settings.manage): API/DB/migration/worker/email/SMS/Zoom/queue/session-generation/subscription-expiry, all derived from live checks/timestamps, no secrets.
- **Attendance**: early check-out now returns `TOO_SOON` with `checkOutAllowedAt` (not DUPLICATE). scan-manual E2E 14/14, smoke 24/24, notifications 20/20.
- **Students**: admins add students (optional approve now) and remove them (soft delete, history kept, ID never reused).
- **Navigation**: "View website" in portal top bar; public header shows "My dashboard" for signed-in users (localStorage hint set by the portal, cleared on logout).
- **Security**: Render deploy reports NODE_ENV unset/"development"; code now treats `RENDER=true` as deployed for Secure cookies and no Swagger (`isDeployed()` in apps/api/src/env.ts). Sonar findings fixed: button types, garbled Sinhala aria-label, Math.random in email ids; PayHere MD5 is protocol-mandated.
- **Mobile**: 70 portal routes + 9 public routes audited at 320 px: no page overflow; profile key/value list fixed.
- **Footer/contact**: redesigned footer, home contact section with Google Map + Get directions, floating WhatsApp button, social icons. Verified details only (address, phone +94775031015, WhatsApp +94772895859 in apps/web/lib/contact.ts); email, hours, social links, WhatsApp greeting, Maps embed URL and place link are editable in Settings → General and hidden until set.
- Unit tests: api 57, worker 24, validation 10, i18n 2.

Blocked on the owner (cannot be done by an agent):
1. Render: set `NODE_ENV=production` on the API service (also enables the JWT-secret startup guard); decide whether to delete the unused paid worker service.
2. GitHub Actions: jobs do not start, "account is locked due to a billing issue". SonarCloud gate also fails (mostly test-fixture passwords and CI placeholder values).
3. Email: SMTP saved but in sandbox and no successful delivery; Gmail needs an App Password, then a test send.
4. SMS: Notify.lk saved in sandbox; keep off until SIPSARA sender ID approval and explicit authorization.
5. Settings → General: add verified email, opening hours, social links and the exact Google Maps embed/place links (the current map is an address search and may not pin the building).
6. Real-device camera tests (Android Chrome, iPhone Safari, Firefox) not done.
7. ID-card back artwork still has baked-in sample text (needs clean artwork); Zoom client secret rotation.


## 2026-12-07 shared mobile responsiveness

- Improved the shared Next.js mobile layout for page headers and action buttons, portal content spacing, form grids, dialogs, exam controls, and non-data tables. Changes apply across public pages and signed-in portals rather than being repeated route by route.
- Fixed narrow public-header sizing so login/register icons remain within their mobile touch targets, and restored appropriately sized institute branding at very small widths.
- Verified `pnpm --filter @skh/web typecheck`, `pnpm --filter @skh/web build` (93 routes), and `git diff --check`. Browser viewport verification was not run because Playwright is not installed in the workspace.

## 2026-12-07 durable ID-card assets and Vercel access

- Added database-backed private storage for document artwork (`DocumentAsset.data`) and student photos (`StudentPhoto`), keeping authenticated, branch-scoped delivery and legacy filesystem reads. New uploads no longer depend on Render's ephemeral local disk.
- Added the non-destructive `20261207120000_durable_private_assets` migration. It has not been applied to any database; production migration/deployment is blocked until database and Render/Vercel access are available.
- The local `IT` template's referenced `Front_Layered.png` and `Back_Layered copy.png` are absent from local storage. The available preview artwork contains sample-only personal/QR data and was not reused. Those approved clean artwork files and any missing student photos must be re-uploaded after deployment.
- The existing Vercel project link is present in `.vercel/project.json`; the connected Vercel account reports zero teams, so no project settings or deployments were changed. Production HTTP/network, logs, authenticated browser rendering, and restart persistence remain unverified.
- Verified: Prisma schema validation; API typecheck and production build; eight focused API tests; web typecheck. `pnpm test:e2e` was not run because `TEST_DATABASE_URL` is unset. Prisma client generation hit Windows `EPERM` while renaming the query-engine DLL; do not generate or test against `skh_dev`.

## 2026-12-06 ID-card preview artwork recovery

- Fixed missing private ID-card artwork behavior: the designer now shows an explicit unavailable-artwork placeholder, and the student preview/print action falls back to the live-data branded layout when a saved card image cannot load.
- The current local `IT` template references `Front_Layered.png` and `Back_Layered copy.png`, but those private files are missing from storage. Re-upload the approved artwork through Document Studio to restore that exact design; existing student data and QR credentials are unaffected.

## 2026-12-06 official course catalogue

- Updated the footer branding logo to an explicit 72×48 px display size with accessible alt text.

- Recovered `/p/about` after stale Next.js `_next/static` assets produced 404/text-plain MIME errors: stopped the stale Next/API listeners and restarted `pnpm dev:all` with a clean dev asset build. The About page now loads with global CSS and 0 browser console errors.

- Installed the five approved institute course banners under `apps/web/public/course-banners/` and assigned matching private `coverKey`/`thumbnailKey` records in `storage/course-images/` for Computer Basics with Basic Spoken English, Basic Spoken English, School ICT, Little Coder and MS Office & Multimedia.
- Browser verification confirmed all five banner assets return HTTP 200 with `image/png`; the public course catalogue and detail cards use the approved images.

- Renamed the existing `computer-basics` course to `Computer Basics with Basic Spoken English` (`මූලික පරිගණක සහ මූලික කථන ඉංග්‍රීසි පාඨමාලාව`) while preserving the `computer-basics` slug and keeping Basic Spoken English separate.

- Applied migration `20261206153000_official_course_catalogue` to add editable course metadata, course/grade and course/teacher associations, and student course interests.
- Essential `pnpm db:seed` now inserts five genuine published course records without demo or operational data: Computer Basics, Basic Spoken English, School ICT – Grades 6–11, Little Coder Programme, and MS Office & Multimedia.
- School ICT is associated with Grade 6, 7, 8, 9, 10 and 11 records. No classes, schedules, sessions, teachers, students, enrollments or payments were created.
- Added public `/courses` catalogue and `/courses/[slug]` details, homepage course cards, footer course links, registration course preselection, and Sinhala/English metadata rendering.
- Expanded LMS course authoring with bilingual descriptions, category, objectives, syllabus, fees, duration, audience, requirements, delivery modes, featured/enrollment flags, SEO metadata, teacher/grade associations, status (draft/published/archive), and thumbnail/cover upload endpoints.
- Browser verification passed for the catalogue and School ICT detail in Sinhala and English. Registration with `?course=school-ict` loads without browser errors.
- API and web typechecks pass, i18n parity passes, 36 API unit tests pass, web production build generated 92 routes, and isolated smoke E2E passed 24 checks.

## 2026-12-06 final cleanup handover status

- Remaining core data reviewed and confirmed fixture cleanup applied transactionally: remaining students 1, guardians 1, teachers 0, classes 0.
- Preserved the genuine student/guardian account `Sameera Kelum` (`SKH-2026-000011`) and the verified official administrator email `sameerakelum16@gmail.com`. Identifier sequences and dependent audit history were not reset.
- Removed the confirmed subscription cancellation, manual-test and UI/E2E fixture students, guardians, teachers and classes, plus linked fixture dependencies.
- Disabled confirmed development/E2E user accounts and revoked their sessions; retained the development Super Admin and its audit history while a genuine administrator remains unverified.
- Updated the secure administrator CLI to accept a password interactively in a local terminal, promote an existing official account with an institute-wide Super Admin role, activate it, and revoke its existing sessions when created or reinitialised.
- Removed demo credential lists from public repository handover documentation. The login UI has no demo credentials or quick-login controls.
- Database isolation remains enforced: normal startup/migrations do not seed demo data; `pnpm db:seed:demo` is opt-in; `pnpm test:e2e` creates uniquely named `/skh_test_*` databases and guards against running against `skh_dev`.
- Public localhost browser verification rendered the landing page with 0 console errors. Full administrator/browser handover remains blocked until the genuine account is present and password login is actually verified.

Last updated: 2026-12-06

## Last verified build status

- Migrations applied on local PostgreSQL (UTF-8 `skh_dev`, :5433), latest `20261206150000_session_kinds_note` (SessionKind EXTRA/MAKEUP/EXAM, ClassSession.note).
- Typecheck clean: api, worker, web. Unit tests: api 27, worker 10, validation 10, i18n 2. `pnpm check:i18n` passes.
- E2E (live API + worker + DB, `WORKER_LOG=<worker stdout>`), 2026-12-06, all pass:
  smoke 24, academics 31, notifications 20, finance 33, lms 26, zoom 29, exams 49, assignments 29, admin 30,
  announcements 15, settings 24, profile 24, branches 14, stream 7, attendance-history 14, backup 6, records 30.
- 2026-12-06 later run (API from current source on :4100, worker-independent suites only): smoke 24, academics 31, finance 33, lms 26, exams 49, assignments 29, announcements 15, settings 24, stream 7, attendance-history 14, backup 6, records 30, scan-manual 14 — all pass. Worker-dependent suites (notifications, admin, branches, profile, zoom) NOT re-run: they need the worker log file, which only exists after restarting `pnpm dev:all` with the new log tee. Unit: api 32, worker 10, validation 10, i18n 2. Typecheck api/worker/web/mobile clean. Production builds api/worker/web pass; compiled API served /health/live, /health/ready (db up) and refused anonymous/invalid requests.
- 2026-12-06 scheduling run (API on :4100): scheduling 32, smoke 24, academics 31, scan-manual 14 pass; browser flow (Playwright, web on :3100) verified New class → Create & generate → schedule drawer → timetable → scanner open attendance, no console errors.
- Tests use test-owned fixtures (`tests/e2e/_fixtures.mjs`); none depend on the seeded schedule or time of day.
- Web production build verified 2026-12-06 with `pnpm --filter @skh/web build`: all 90 routes generated, including `/admin/id-cards`, `/admin/resources`, `/admin/homepage`, `/admin/seo`, `/admin/media`, and `/settings/finance`; public metadata now reads the persisted SEO setting. API and worker production builds also pass independently. Full `pnpm build` reached Prisma generation but Windows returned EPERM while renaming the Prisma query-engine DLL, likely because a running local process holds it; no process was force-killed.
- Docker/compose/nginx/CI files are written but NOT executed (no Docker on dev machine; repo not pushed).
- `pnpm lint` currently succeeds with Turbo reporting no lint tasks configured. Root `pnpm typecheck` reaches all application checks but still stops at Prisma client generation with the Windows EPERM DLL rename lock; focused API/worker/config/web/mobile checks pass. The live E2E run requires the already-running worker stdout path via `WORKER_LOG`; without that environment variable the suite intentionally stops after the first worker-dependent script.

## Implemented

- Local fixture cleanup (2026-12-06): verified a private PostgreSQL archive of `skh_dev` before a transactional cleanup. Removed 50 students, 50 guardians, 17 teachers, 106 linked test login records, 133 classes, 169 sessions, 91 enrollments, 7 courses, 12 assignments, 35 examinations, 25 invoices, 35 payments, and associated fixture records. Removed seven byte-verified test video files from private storage and retained recoverable copies with the backup. Preserved one branch, six CMS pages, eight document templates, four identifier sequences, five system settings, integration configuration, and audit history. Five students, two teachers, and seven classes remain where ownership or dependencies need review. Four retained fixture classes and the sample teacher were removed from the public catalogue. Verified the sole development Super Admin login and live dashboard API. The genuine administrator still needs to be established.
- Test isolation (2026-12-06): `pnpm db:seed` seeds essential roles and permissions. Demo data requires `pnpm db:seed:demo`. Startup applies migrations without demo seeding. The `pnpm test:e2e` runner creates and removes a uniquely named local PostgreSQL database per run, uses its own API, worker and storage, and verifies a database marker before suites can send requests. Seven isolated suites passed 180 checks (smoke, academics, notifications, finance, LMS, manual scan, scheduling). API, worker, and web production builds passed. Localhost HTTP checks passed. Browser empty-state checks remain unverified because the browser access host was unavailable.

- Public navigation verification (2026-12-06): confirmed the home page, courses, classes, About, FAQ, Privacy, Terms, Refunds, Student Safety, registration, and login routes return HTTP 200 while logged out. Shared footer navigation includes the public course/class/teacher/about/contact links and policy pages. Fixed the home Contact section to use the configured WhatsApp number instead of incorrectly reusing the branch phone.

- Document Studio foundation (2026-12-06): persisted `DocumentTemplate`, published `DocumentTemplateVersion`, `DocumentAsset`, and immutable `DocumentIssue` data models; migration applied; granular document permissions seeded; branch-scoped template CRUD, duplicate, publish, archive and rollback APIs; and a professional `/admin/documents` canvas editor with dynamic fields, shapes, secure QR rendering, drag positioning, properties, undo/redo, duplicate/delete, zoom, autosave, print preview and publish actions. Student ID/name clicks open an audited, real-QR preview with front/back views; the student-ID designer supports two-sided layouts and orientation controls; published templates drive card preview and physical-size print rendering, preferring a published template for the student's branch over the institute-wide default. Individual sample-record previews are fetched through a branch-scoped API and never expose QR secrets in the response. Latest verification: API and web typechecks pass, API tests pass (34), i18n key check passes.
- Document Studio continuation: added authenticated inline student-photo delivery for ID previews, safe expanded binding resolution, keyboard copy/paste, fit-to-page, and a 300-DPI browser PNG export path using the declarative template canvas. Focused API tests pass (36) and API/web typechecks pass. PDF generation, full asset registry, and the broader certificate/finance/profile document workflows remain outstanding.
- Document Studio PDF foundation: added `pdfkit`/`qrcode` and a permission- and branch-scoped `GET /admin/documents/templates/:templateId/students/:studentId/pdf` renderer for persisted templates, with real QR generation, private photo embedding, physical millimetre page sizing, and front/back output; the ID designer now exposes Download PDF when an authorized student preview is open. API/web typechecks and 36 API tests pass. Sinhala font embedding and broader document-type routes still require completion.
- Student ID preview-to-edit browser verification: moved the designer under `PortalShell` so it receives the authenticated permission context, and passed the selected student ID into the editor route. Playwright verified the record-backed card preview and opaque QR, then opened the designer with `studentId` and `returnTo` query parameters without client errors. The local database has no student ID template, so the designer correctly opened its template-creation dialog; no template was created or published during the check. Web/API typechecks and 36 API tests pass.
- ID-card PDF completion (2026-12-06): the authorized template PDF endpoint now defaults to a two-page physical artifact containing front and back sides (`side=both`), while preserving explicit single-side `front`/`back` requests. The designer Download PDF action requests the combined artifact; QR credentials remain opaque and student photos remain private.
- ID-card data contract fix (2026-12-06): the student list now includes the authorized branch object used by `/admin/id-cards`, so Grade/Branch columns no longer render as `—` when records contain those relations. Existing running API processes must be restarted before this source change is visible.
- ID-card preview fallback fix (2026-12-06): when no published template is available, the preview and print paths now still expose a selectable backside and render a branded backside; the fallback front includes a private photo when present or an explicit photo placeholder. Seed synchronization was run without resetting the database so existing role grants include document-template permissions.
- ID-card editing entry point (2026-12-06): the ID-card page now uses a shared designer-navigation helper that opens `/admin/documents` in `STUDENT_ID` mode and carries the selected student into the live preview context. The existing designer tools remain the editing surface: add text/dynamic fields/photos/logo/QR/signature/seal/barcode/shapes, drag, resize, edit properties, reorder, lock, delete, undo/redo, switch front/back, save and publish.
- Seeded document templates (2026-12-06): `pnpm db:seed` now creates and publishes persistent institute-wide starter templates, without overwriting existing templates: horizontal and vertical Student ID cards with editable front/back layouts, an achievement certificate, and an invoice. Each has a version-1 record for rollback/history.
- Document artwork assets (2026-12-06): added permission- and branch-scoped private image asset upload/list/archive/file delivery for PNG, JPEG, and WEBP artwork. The designer now shows an Images & artwork library, uploads images without public storage URLs, inserts selected artwork as editable canvas elements, and includes those assets in browser preview/PNG and authorized PDF rendering. Word-created artwork should be exported to PNG/JPG/WEBP before upload; DOCX itself is not rasterized in-browser.
- Student photo import and artwork fitting (2026-12-06): the designer can now upload/replace the selected student's private photo directly when a `studentId` preview is open, refresh the live preview, insert uploaded artwork as a dedicated image element, and edit contain/cover fitting. API/web typechecks and all 36 API unit tests pass.
- Reference-style branded ID templates (2026-12-06): seeded additional published horizontal and vertical Student ID templates with purple header/footer bands, gold accent bands, framed photo area, live logo rendering, student identity fields, QR area, and branded backsides. Existing templates are preserved; the new branded templates become the default seeded choices.
- Local startup recovery (2026-12-06): an interrupted embedded PostgreSQL process left a stale `postmaster.pid`/recovery window; the data directory recovered automatically when restarted, migrations applied successfully, and API readiness returned `{"status":"ok","db":"up"}`. `scripts/dev.mjs` now retries Prisma migration deployment during database recovery instead of failing on the first connection attempt.
- Reference design default (2026-12-06): published `Sipsara Reference Student ID - Horizontal` as the institute-wide default, with the reference-style purple/gold bands, logo area, photo area, student data blocks, QR area, and backside. Existing templates were retained and no database reset was performed.
- Certificate preview fix (2026-12-06): `/admin/certificates` now has a real preview action for every certificate, opening a branded certificate modal with student/title/number/status data and a print-preview action. The existing public verification and PDF download actions remain available.
- Public certificate verification redesign (2026-12-06): `/verify/:code` now uses a branded certificate-first layout with clear valid/revoked status, certificate details, responsive styling, and a visible revoked watermark. Printing is available only for valid certificates; revoked certificates explicitly disable printing.
- ID-card runtime compatibility fix: `/admin/id-cards` now falls back to the existing authorized single-item bulk card endpoint when an already-running pre-Document-Studio API returns 404 for the newer single-preview route; missing legacy template-list support is treated as an expected compatibility condition, while authorization and other failures remain visible. Verified against the screenshot's `SKH-2026-000055`: the running stack returned the real student data and QR without rotating credentials; web/API typechecks pass.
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
- Student ID cards: branch-scoped print endpoint with opaque QR credentials, audited reissue rotation, localized admin print UI.
- Learning resources: private upload/list/delete/download API with MIME allow-list, size limits, storage path checks, audit events, localized admin upload/list UI, sidebar navigation, and protected learner lesson-resource metadata/download access.
- CMS completion: homepage editor now persists the audited `home` CMS page and displays published copy on the public landing page; SEO settings are validated and persisted through `institute.seo` with a localized admin editor.
- Media library: private lesson-video index with course/lesson context, status and size, audited safe deletion that detaches lessons before removing the file, and localized admin UI; the existing signed streaming/upload workflow remains intact.
- Mobile offline attendance: Expo Camera/manual scans queue locally in AsyncStorage when connectivity is unavailable and sync independently through `/attendance/sync` when the app returns to the foreground or the operator retries.
- Mobile learner sections: student/parent-selected views now expose timetable, assignments, exams, payments, and notifications through protected API-backed detail cards, while preserving the existing child selector and QR flow. Assignment cards can save written drafts and submit them through the existing learner-scoped endpoints; the client also leaves multipart request headers to fetch for future attachments.
- Mobile staff workspace: non-student/non-parent users now receive a role-aware staff home with the next seven days of teaching timetable data instead of an empty child view.
- Mobile packaging: `expo config --json` validates the SDK 53 app configuration, camera/notification plugins, Android permissions, and iOS/Android identifiers.
- Subscription administration: the admin subscriptions page now has permission-gated start and cancellation dialogs that resolve an active/alumni student within the caller's branch scope, load active packages, invoke protected subscription endpoints, audit cancellation reasons, and refresh the server-side table.
- Records E2E (`tests/e2e/records.mjs`, 30 checks, 2026-12-06): certificate issue/verify/revoke plus subscription start (pending invoice reuse), staff listing, permission/IDOR refusals, reasoned cancellation, double-cancel conflict, status filter, and audit entry with reason.
- Scanner (`/scan`): lists every session of the Colombo calendar day (previously only ±2 h, so the page was empty outside class hours); empty state explains why and links to the timetable. Roster rows have manual Check in / Check out (same `/attendance/scan` path, so lateness, duplicates, 2-minute minimum stay and parent alerts apply) and, with `attendance.correct`, Mark absent with a required reason. E2E `tests/e2e/scan-manual.mjs`.
- Dev logs: `scripts/dev.mjs` also writes each service's output to `.dev-logs/<name>.log` (git-ignored); E2E fixtures default `WORKER_LOG` to `.dev-logs/worker.log`.
- Fixed client crashes on `/admin/teachers` and `/support` (useMe called outside PortalShell). All 68 portal routes load for the super admin.
- CSV export guard also neutralises cells starting with tab/CR.
- Certificate delivery: the public certificate verification view now provides a print/PDF-to-file action with print-only certificate styling while preserving the minimal public verification payload.
- Finance reporting: the live finance report now exposes a branch-scoped CSV export only to users with `reports.export` or `finance.export`, covering current summary metrics, payment methods, and monthly income series.
- Finance settings: added the persisted, audited `settings.finance` section for default invoice due days, monthly due day, and validated invoice/receipt number formats; invoice creation, monthly generation, and receipt issuance now use those settings.
- Handover documentation: expanded `README.md` with local setup, API/worker/web/mobile commands, administrator operating steps, deployment requirements, and explicit external-verification limits.
- Zoom recording consent: the integration settings now expose cloud-recording mode and an explicit consent confirmation; persisted string settings are parsed safely so automatic recordings are enabled only when both are configured.
- Student recording consent: registration stores a separate optional `RECORDING` grant. New Zoom meetings start with automatic recording disabled. Before issuing a scheduled host link, Sipsara checks the latest decision for each active enrollee, applies the required recording mode, and confirms Zoom reports that mode. Live Zoom testing and starts outside Sipsara remain outside the verified workflow.
- Consent administration: staff with `students.manage` can review and append grant/revoke decisions from the student table. Auditing and the decision are atomic. The latest decision controls eligibility, with a denial taking precedence at equal timestamps. API unit coverage includes late revocation and a simulated Zoom response that leaves the old setting in place.
- Support workflow: added authenticated student/parent help requests, threaded replies, private PDF/image/DOCX attachments with protected downloads, closed-ticket protection, and support-staff ticket listing/status/assignment controls. Agent assignment is limited to active users holding `support.handle` within the caller's branch scope; branch-aware student checks, audit events, and localized web portal navigation remain enforced.
- TypeScript editor warning: shared `tsconfig.base.json` now explicitly ignores the installed compiler's deprecated `moduleResolution: node` warning; API, worker, and config typechecks pass.
- Dashboard visual refresh: branded hero, royal-purple sidebar, responsive settings rail backed by persisted account preferences.
- Mobile foundation (`apps/mobile`): Expo shell, secure access/refresh token storage, mobile auth response handling, refresh rotation, configurable `EXPO_PUBLIC_API_URL`, bilingual role-aware home shell, and sign-out. Student summaries now load from `/me/students/:id/summary` with today’s timetable rows, parents load verified children from `/me/children` with child selection into the protected summary view, student attendance QR renders from `/attendance/my-qr`, users with `attendance.scan` receive an Expo Camera scanner with active-session lookup, manual fallback, direction selection, idempotent scan requests, and server-result feedback, physical devices register Expo push tokens through `/notifications/devices`, and the student dashboard has user-scoped notification and available-exam counts with recent notification display and read-all action through `/notifications` and `/me/exams`.

- Class scheduling (2026-12-06): New class dialog with weekly times and "Create class" / "Create class & generate timetable"; schedule drawer per class (add/edit weekly times with update-or-keep future sessions, end a time with remove/keep/cancel-with-reason, Generate sessions now with created/duplicate/holiday counts, one-off EXTRA/MAKEUP/EXAM sessions with note and optional guardian notification via outbox `class.added`); per-class timetable status (OK/NO_SCHEDULE/NO_SESSIONS/SCHEDULE_ENDED/INACTIVE), "only problems" filter, bulk "Generate missing sessions"; class search box (list capped at 100); timetable Week/List views with kind chips, notes, add-session dialog and links to scanner/attendance history. Ending a time sets validUntil to yesterday (Colombo) so the worker cannot re-create it. All changes audited.

- Production ID-card artwork repair (2026-12-09): live 404s were legacy `DocumentAsset` rows whose bytes lived only on Render's ephemeral disk. `scripts/repair/backfill-asset-bytes.cjs` filled NULL `data` only from durable rows with identical name+byte size (3 rows filled; `f8ca363a…` has no source and is unreferenced). Templates, versions and QR untouched. Live browser verification still pending a working admin sign-in.
- Timetable (2026-12-09): Day/Week/Month/List views; teacher, room and branch filters (`GET /sessions` accepts `teacherId`, `classroomId`; requested branch only narrows scope; range capped at 62 days); session dialog shows teachers and adds Open/Close attendance (today, `attendance.scan`) and Start online class (`zoom.manage`, existing audited host link). Weekly slots can be paused/resumed (`Schedule.pausedAt/pauseReason`, migration `20261209100000_schedule_pause`, `POST /schedules/:id/pause|resume`, audited); paused slots are skipped by API and worker generation, resume regenerates 21 days, class status `PAUSED`. Typechecks pass, 43 API tests + i18n parity pass; not yet exercised end-to-end (local stack was down).

## Next recommended (exact next task first)

1. Restart `pnpm dev:all` so :4000 API and worker run the scheduling code and the new `class.added` handler (they were started from older source).
2. Run `tests/e2e/scheduling.mjs` against a restarted stack and add E2E for pause/resume and the new session filters.
3. Continue closing remaining reporting, integration, and portal gaps from the master specification.
4. Verify the completed Expo mobile shell on device/emulator, including offline attendance and assignment submission behavior.
5. Verification at 360/390/768/1024/1366/1440/1920 in all seven themes; fix defects.
6. Production builds (`NEXT_DIST_DIR=.next-build`), security review, final handover report.

## Known issues / notes

- Backup create/download round-trip with a real `pg_dump` is NOT exercised locally (no pg_dump on this machine); format verified with a synthetic archive through `restore.mjs`.
- Web production build can run beside the dev server with `NEXT_DIST_DIR=.next-build npx next build` (restore tsconfig.json/next-env.d.ts afterwards).
- Never delete the embedded Postgres data dir or force-kill shared Postgres.
- `apps/api/.env` holds LOCAL TEST PayHere values (not a real merchant) used by tests/e2e/finance.mjs.
- Without SMS/email credentials, deliveries are recorded as DEV_LOGGED — nothing is sent externally.
- E2E runs leave test-owned classes/sessions (prefixes NT-, ZM-, AH-, SM-, SC-, UI-; their weekly times are ended) in the dev database; they are fictional.
# Neon cloud database status (2026-12-06)

- Neon production branch was verified with the existing Prisma schema and all nine migrations were applied with `prisma migrate deploy`; no database reset or demo seed was run.
- Local `skh_dev` remains the recovery/source database. Neon uses the pooled runtime URL and the unpooled URL is reserved for Prisma migrations/administrative operations.
- Neon was not bulk-loaded with ambiguous operational/test records. The non-demo seed was attempted idempotently but interrupted during slow cloud execution after partial permission insertion; roles, catalogue, CMS and genuine account transfer remain pending review.

