# Deployment

> **සිංහල සාරාංශය:** විස්තරාත්මක යෙදවීමේ මාර්ගෝපදේශය [../DEPLOYMENT.md](../DEPLOYMENT.md) හි ඇත. වසම් සැකසීම [../DOMAIN_SETUP.md](../DOMAIN_SETUP.md) හි ඇත.

- Full guide (Docker compose, environment, integrations, backups, upgrades): [../DEPLOYMENT.md](../DEPLOYMENT.md).
- Domain and hosted setup (Vercel web, Render API, LankaHost DNS): [../DOMAIN_SETUP.md](../DOMAIN_SETUP.md). Configuration files: `render.yaml`, `vercel.json`.
- Object storage: [../object-storage.md](../object-storage.md).
- Help Center release steps: apply migration `20261217090000_help_center`, re-run the role seed so `docs.manage` is granted, then `pnpm docs:import`. Ship `docs/manuals/files` with the API (or set `HELP_MANUALS_DIR`).
- Known: GitHub Actions jobs do not start while the GitHub account has a billing lock; the hosted Render/Vercel status cannot be verified from the development machine.
