# Developer setup

> **සිංහල සාරාංශය:** `pnpm install` කර, `node scripts/dev.mjs` මගින් දත්ත ගබඩාව, API, worker සහ වෙබ් එකවර ආරම්භ කරන්න. පරීක්ෂණ සඳහා වෙනම, තාවකාලික දත්ත ගබඩාවක් භාවිතා කරන්න.

Requirements: Node 24, pnpm 11. Docker is optional.

```sh
pnpm install
cp .env.example .env          # fill in local values; never commit .env
node scripts/dev.mjs          # embedded PostgreSQL on :5433 (if free), migrations, API :4000, worker, web :3000
```

Without the unified script:

```sh
node scripts/devdb/start.mjs  # local PostgreSQL on :5433
pnpm db:deploy && pnpm db:seed
pnpm docs:import              # load help articles into the local DB
```

## Tests

| Command | Scope |
|---|---|
| `pnpm lint` | ESLint |
| `pnpm typecheck` | all packages |
| `pnpm -r test` | unit tests (vitest) |
| `TEST_DATABASE_URL=postgresql://…:5433/skh_test node scripts/test-e2e.mjs [suites]` | E2E suites in `tests/e2e`, against a throwaway database the script creates and drops |
| `pnpm check:i18n` / `pnpm docs:check` | message keys / documentation |

Never point E2E or screenshot runs at real data. Shared packages must be built before the API runs (`pnpm --filter @skh/config exec tsc -p tsconfig.json`, likewise validation, types, i18n, database).
