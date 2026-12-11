# Backup and disaster recovery

> **සිංහල සාරාංශය:** සුපිරි පරිපාලකට *Admin → Backups* හි සංකේතිත backup සෑදිය හැක. ප්‍රතිස්ථාපනය කිසි විටෙක වෙබ් අතුරුමුහුණතෙන් සිදු නොකෙරේ; හිස් නව දත්ත ගබඩාවකට පමණක් ප්‍රතිස්ථාපනය කරන්න. `APP_ENCRYPTION_KEY` වෙනම ආරක්ෂිතව තබා ගන්න.

- In-app encrypted backups (`.skhbak`, AES-256-GCM, key derived from `APP_ENCRYPTION_KEY`): see [../DEPLOYMENT.md](../DEPLOYMENT.md#backups).
- Decrypt: `scripts/backup/restore.mjs` (touches no database). Then `pg_restore` into a new, empty database and switch `DATABASE_URL`.
- Restore drill: `scripts/backup/restore-drill.mjs` restores into a temporary database on a **local** server only, checks tables, row counts and foreign keys, and drops it.
- Also keep nightly `pg_dump -Fc` copies off-server and back up object storage (lesson videos, backup files).
- Losing `APP_ENCRYPTION_KEY` makes backups and stored integration secrets unreadable: store it separately.
