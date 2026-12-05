# Sipsara Knowledge Hub Education Institute

Learning and institute management platform (physical, online and recorded classes; attendance; finance; exams) with Sinhala and English interfaces.

**Status:** in active development — see [PROJECT_STATE.md](PROJECT_STATE.md). Setup and conventions: [AGENTS.md](AGENTS.md).

## Local development login accounts

These accounts are created by `pnpm db:seed` on a **development database only**. They hold fictional data and must never exist in production.

Open http://localhost:3000/login. Every account uses the password **`Shipsara@2026`**.

| Role | Username |
|---|---|
| Super admin | `superadmin@dev.skh.local` |
| Institute admin | `admin@dev.skh.local` |
| Branch manager | `manager@dev.skh.local` |
| Accountant | `accountant@dev.skh.local` |
| Receptionist | `reception@dev.skh.local` |
| Attendance scanner | `scanner@dev.skh.local` |
| Teacher | `teacher@dev.skh.local` |
| Parent | `parent@dev.skh.local` |
| Student | `SKH-2026-000001` |

For a real deployment, create the first admin with your own strong password, and do not run the development seed.
