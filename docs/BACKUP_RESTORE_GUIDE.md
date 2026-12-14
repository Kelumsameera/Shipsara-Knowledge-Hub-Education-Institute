# Restore rehearsal

Use the [backup guide](help/en/backups-and-restore.md) and [restore drill](../scripts/backup/restore-drill.mjs). Keep encryption keys separate from encrypted backups. Confirm client tools match the PostgreSQL server version.

For synthetic verification set PG_BIN to the local PostgreSQL tools directory and TEST_DATABASE_URL to the isolated loopback namespace. Run pnpm test:e2e backup. Require checksum, decryption, migration count, foreign key and source count checks. Record discrepancies before considering any recovery. A database restore does not verify object storage. Rehearse media recovery separately. Production restore requires explicit approval.
