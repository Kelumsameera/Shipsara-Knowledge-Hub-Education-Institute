# Troubleshooting

> **සිංහල සාරාංශය:** පොදු ගැටලු සහ විසඳුම්.

| Symptom | Check |
|---|---|
| Login works locally but not in production | Cookies are `Secure`: the site must use HTTPS; `WEB_ORIGIN` must match the site |
| API exits on start in production | `JWT_SECRET` still contains "dev"/"change", or `APP_ENCRYPTION_KEY` is not 32 bytes base64 |
| Notifications not sent | Worker heartbeat (system health page); integrations still on `DEV_LOGGED` adapters; delivery log errors |
| Sinhala shows as boxes | Database not UTF-8, or fonts not loaded; PDFs must be built with `pnpm docs:manuals` (Chrome shapes Sinhala) |
| Help article missing | It is not `PUBLISHED`, or your role cannot see it (`/admin/documentation`) |
| Manual download returns 401/404 | Restricted manual: sign in with a role in its audience; or the file is not deployed (`HELP_MANUALS_DIR`) |
| `docs:check` says generated docs are stale | Run `pnpm docs:generate` and commit |
| E2E storage suite skipped | No S3-compatible server configured locally (MinIO) |
| Backup page refuses | `pg_dump` 17 not found: set `PG_DUMP_PATH` |
