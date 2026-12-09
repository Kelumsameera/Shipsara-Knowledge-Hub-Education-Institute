# Durable object storage (lesson videos and backups)

Render's disk is wiped on every deploy, so lesson videos and database backups must live in an S3-compatible
private bucket. The code supports any S3-compatible service; nothing is purchased by the code.

## Recommended free option: Cloudflare R2
- Free tier: 10 GB storage, 1M writes and 10M reads per month, **no egress fees** (video playback is egress).
- Backblaze B2 (10 GB free) also works (`S3_FORCE_PATH_STYLE=true` is not needed for B2's S3 endpoint).
- Neon (PostgreSQL) is NOT used for files: 2 GB videos never go into the database.

## Setup (owner, ~10 minutes)
1. Cloudflare dashboard → R2 → create bucket `sipsara-private` (keep **public access off**).
2. R2 → Manage API tokens → create a token with *Object Read & Write* on that bucket only.
3. Bucket → Settings → CORS policy (browsers upload parts directly):
   ```json
   [{ "AllowedOrigins": ["https://sipsara-knowledge-hub.vercel.app"], "AllowedMethods": ["PUT", "GET", "HEAD"],
      "AllowedHeaders": ["*"], "ExposeHeaders": ["ETag"], "MaxAgeSeconds": 3600 }]
   ```
4. Render → API service → Environment (secret values typed there only, never in chat or git):
   `S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com`, `S3_REGION=auto`, `S3_BUCKET=sipsara-private`,
   `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`. Optional `BACKUP_RETENTION_COUNT` (default 14), `MAX_VIDEO_BYTES` (default 2 GiB).
5. Admin → System shows `objectStorage.configured: true`; Admin → Backups shows "copied to permanent private storage".

## How it works
- Videos: teacher picks a file → API creates a multipart upload → browser PUTs 16 MiB parts straight to the bucket with
  1-hour presigned URLs (3 in parallel, retried) → API completes using the part list from the store (never client ETags)
  and checks the final size. Interrupted uploads resume when the same file is chosen again; abandoned ones are aborted after 48 h.
- Playback: the signed stream link redirects to a 2-minute presigned GET; R2 serves HTTP Range requests (seeking).
- Backups: encrypted (AES-256-GCM) archive is copied to `backups/`, confirmed by size + SHA-256, retention keeps the newest N.
  "Verify" decrypts the whole archive in memory and checks the GCM tag and pg_dump header. Restore stays an operator task
  (download → `scripts/backup/restore.mjs` → `pg_restore` into an empty database) so a click can never overwrite live data.
