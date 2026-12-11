# Maintenance

> **සිංහල සාරාංශය:** යාවත්කාලීන කිරීමට පෙර backup එකක් ගන්න, migrations යොදන්න, පසුව සෞඛ්‍ය පරීක්ෂා කරන්න. ලේඛන වෙනස් කළ විට `pnpm docs:check` ධාවනය කරන්න.

- **Upgrades:** backup → `pnpm db:deploy` → restart api/worker/web → check `/api/v1/health/ready` and the worker heartbeat on the admin system-health page.
- **Permissions changed:** re-run `pnpm db:seed` (roles only in production), then `pnpm docs:generate`.
- **Help content changed in the repo:** `pnpm docs:check`, `pnpm docs:import`, `pnpm docs:manuals`, commit `docs/manuals/files`.
- **Notification failures:** admin delivery log; the worker retries with backoff up to 10 attempts.
- **Dependencies:** keep `pnpm-lock.yaml` committed; run the full test set before deploying.
