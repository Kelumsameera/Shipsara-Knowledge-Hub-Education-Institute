# Deploying Sipsara Knowledge Hub

This guide is for whoever runs the servers. It covers a single-server Docker deployment. Nothing here has been deployed yet: the Dockerfile and compose file were written without Docker available on the development machine, so do a full trial run on a staging server first.

## What runs

| Service | Purpose | Port (inside compose) |
|---|---|---|
| `db` | PostgreSQL 17, UTF-8 (required for Sinhala) | 5432 |
| `migrate` | One-shot: applies migrations, seeds roles and permissions | — |
| `api` | NestJS REST API, `/api/v1` | 4000 |
| `worker` | Outbox delivery (SMS / email / push), reminders, session generation, subscription expiry | — |
| `web` | Next.js public site and portals | 3000 |
| `nginx` | Single public origin; `/api/*` → api, everything else → web | 8080 → 80 |

Redis is not required: the worker uses a PostgreSQL-backed queue.

## First deployment

1. Install Docker Engine and the compose plugin on the server.
2. Create the environment file:
   ```sh
   cp .env.example .env.production
   ```
   Set at least:
   - `NODE_ENV=production`
   - `POSTGRES_PASSWORD`: long and random
   - `JWT_SECRET`: `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"`
   - `APP_ENCRYPTION_KEY`: exactly 32 bytes, base64. Generate with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. **Back this up**: stored integration secrets cannot be decrypted without it.
   - `QR_SIGNING_SECRET` and `MEDIA_SIGNING_SECRET`: random strings
   - `WEB_ORIGIN=https://your-domain`
   - `API_PUBLIC_URL=https://your-domain`

   For the live `sipsara.com` domain (Vercel + LankaHost DNS, Render env values) see [DOMAIN_SETUP.md](DOMAIN_SETUP.md).

   The API refuses to start in production if `JWT_SECRET` still contains "dev" or "change".
3. Start the stack:
   ```sh
   docker compose --env-file .env.production up -d --build
   ```
4. Create the first super admin. Production seeding creates roles only, never demo users:
   ```sh
   docker compose exec api node -r ts-node/register/transpile-only src/cli/create-admin.ts
   ```
5. Put TLS in front, using certbot on the host or a load balancer. Cookies are `Secure` in production, so login only works over HTTPS.

## Integrations

Until real credentials are entered, the system uses clearly labelled development adapters. Messages are recorded as `DEV_LOGGED` and nothing is sent.

- **SMS (Notify.lk):** `SMS_PROVIDER=notifylk`, `NOTIFYLK_USER_ID`, `NOTIFYLK_API_KEY`, `NOTIFYLK_SENDER_ID`. The sender ID must be approved by Notify.lk.
- **Email (SMTP):** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (optional `SMTP_SECURE`, `SMTP_FROM_NAME`, `SMTP_REPLY_TO`).
- **Push (Expo):** `PUSH_PROVIDER=expo` (devices register from the mobile app); `EXPO_ACCESS_TOKEN` is optional.
- **PayHere:**
  - Variables: `PAYHERE_MERCHANT_ID`, `PAYHERE_MERCHANT_SECRET`, `PAYHERE_SANDBOX`.
  - Keep `PAYHERE_SANDBOX=true` until a sandbox payment has completed end to end.
  - `PAYHERE_NOTIFY_URL` must be a public HTTPS URL ending in `/api/v1/payments/payhere/notify`, and the domain must be allowed in the PayHere merchant portal.
  - Card refunds are made in the PayHere portal. The system only records refund approvals.

## Backups

- **In the app:** the super admin can create encrypted backups under *Admin → Backups*. Files are written to `storage/backups` as `.skhbak` (AES-256-GCM with a key derived from `APP_ENCRYPTION_KEY`). The API image includes `pg_dump` 17; elsewhere set `PG_DUMP_PATH`. Without `pg_dump` the page says so and refuses to create a backup.
- **Restoring** is never done from the web UI. On an admin machine:
  ```sh
  APP_ENCRYPTION_KEY=<same key> node scripts/backup/restore.mjs sipsara-<id>.skhbak restore.dump
  pg_restore --no-owner --no-privileges --dbname "<EMPTY target database URL>" restore.dump
  ```
  Restore into a new, empty database first, check it, then switch `DATABASE_URL`. Never restore over the live database.
- **Scheduled:** also run `docker compose exec db pg_dump -U skh -Fc skh > skh-$(date +%F).dump` nightly. Copy dumps off the server and test restores with `pg_restore` on staging.
- **Files:** the `storage` volume holds lesson videos. Back it up with the database.
- Store `APP_ENCRYPTION_KEY` separately from the backups.

## Upgrades

```sh
git pull
docker compose --env-file .env.production up -d --build
```

`migrate` applies new migrations before `api`, `worker` and `web` start. Migrations are forward-only, so take a database backup first.

## Health and logs

- Liveness: `GET /api/v1/health/live`
- Readiness, including the database: `GET /api/v1/health/ready`
- Logs: `docker compose logs -f api worker`
- Failed notification deliveries appear in the admin portal under the delivery log.
