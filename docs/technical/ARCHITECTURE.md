# Architecture

> **සිංහල සාරාංශය:** සිප්සාරා පද්ධතිය එක් monorepo එකක ඇති මොඩියුලර් මොනොලිතයකි. වෙබ් යෙදුම (Next.js) `/api/v1` ඉල්ලීම් API (NestJS) වෙත යවයි. API දත්ත PostgreSQL හි ගබඩා කරයි. SMS, ඊමේල් සහ push පණිවිඩ සෘජුවම නොයවයි: ඒවා එම ගනුදෙනුව තුළම `OutboxEvent` වගුවට ලියා, worker ක්‍රියාවලිය පසුව යවයි.

Sipsara Knowledge Hub is a **modular monolith** in a pnpm + Turborepo monorepo.

| Path | What it is |
|---|---|
| `apps/api` | NestJS REST API under `/api/v1` (Swagger at `/api/docs` outside production) |
| `apps/web` | Next.js App Router: public website, `/help`, and the role portals |
| `apps/worker` | Background worker: outbox delivery, reminders, session generation |
| `apps/mobile` | Expo app |
| `packages/database` | Prisma schema, migrations, seed |
| `packages/config` | Permission catalogue, role grants, help visibility, safe Markdown renderer |
| `packages/validation` | Zod schemas, Sri Lankan phone and money helpers |
| `packages/i18n` | English and Sinhala messages (key parity is tested) |
| `packages/types` | API contracts |

## Runtime view

```mermaid
flowchart LR
  B[Browser / Expo app] -->|HTTPS| W[Next.js web<br/>apps/web]
  W -->|rewrite /api/v1/*| A[NestJS API<br/>apps/api]
  B -.->|presigned URL, single operation| S3[(S3-compatible<br/>object storage)]
  A -->|Prisma| DB[(PostgreSQL)]
  A -->|same transaction:<br/>OutboxEvent rows| DB
  WK[Worker<br/>apps/worker] -->|claim rows<br/>FOR UPDATE SKIP LOCKED| DB
  WK --> AD{{Adapters: SMS, email, push<br/>or DEV_LOGGED}}
  A -->|presign| S3
```

Redis is **not** required: the worker uses PostgreSQL rows as a durable queue. If no dedicated worker runs, the API can run the same loops embedded (mode `embedded`); the worker reports its heartbeat to `SystemSetting('worker.status')`.

## Request path and authorisation

```mermaid
sequenceDiagram
  participant C as Client
  participant G as AuthGuard (global)
  participant P as @RequirePermissions
  participant H as Controller
  participant X as AccessService
  C->>G: request + cookie / Bearer token
  G->>G: verify token, set req.auth (also on @Public routes)
  alt not @Public and no auth
    G-->>C: 401
  end
  G->>P: role permissions from packages/config
  P-->>C: 403 if missing
  P->>H: handler
  H->>X: assertStudent / assertClass (object level, branch scope)
  X-->>C: 404/403 if outside scope
  H-->>C: response (audit() for sensitive actions)
```

- Branch scope: `auth.branchIds === null` means institute-wide.
- Global `ThrottlerGuard` (300 requests / minute) and `helmet()` headers.
- Sessions are httpOnly, `SameSite=Lax` cookies, `Secure` in production. Passwords are hashed with argon2id.

## Side effects (transactional outbox)

```mermaid
flowchart TD
  T[Business change in a DB transaction] --> E[emit(): OutboxEvent row]
  E --> C[(commit)]
  C --> W[Worker polls]
  W --> R[handlers.ts: resolve recipients<br/>and preferences]
  R --> D[NotificationDelivery rows]
  D --> A[Adapter send with backoff<br/>max 10 attempts]
```

Who receives what is listed in [generated/notification-matrix.md](generated/notification-matrix.md).

## Help Center

Help articles live in `docs/help/{en,si}/*.md` and are imported into `HelpArticle` rows (`pnpm docs:import`). The API only returns `PUBLISHED` articles the viewer may see (`canViewHelp` in `packages/config/src/help.ts`); anything else is a 404. Bodies are rendered server-side by `renderMarkdown`, which escapes all HTML first. See [HELP_CENTER.md](HELP_CENTER.md).
