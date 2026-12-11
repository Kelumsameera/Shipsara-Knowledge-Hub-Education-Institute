# Help Center and documentation system

> **සිංහල සාරාංශය:** උදව් ලිපි `docs/help` හි ඉංග්‍රීසි සහ සිංහල Markdown ලෙස ඇත. `pnpm docs:import` මගින් දත්ත ගබඩාවට ඇතුළත් කරයි. පරිපාලකයින්ට `/admin/documentation` හි සංස්කරණය, ප්‍රකාශනය සහ සංරක්ෂණය කළ හැක. අත්පොත් `pnpm docs:manuals` මගින් PDF, DOCX සහ Markdown ලෙස සාදයි.

## Sources

- `docs/help/categories.json`: categories.
- `docs/help/en/<slug>.md`: metadata (front matter) and English body. `docs/help/si/<slug>.md`: Sinhala title, summary and body.
- Front matter keys: `title, summary, category, kind (ARTICLE|FAQ|RELEASE_NOTE), visibility (PUBLIC|SIGNED_IN|RESTRICTED), roles, permissions, order, tags, keywords, context, related, manuals`.
- `context` keys must match `HELP_CONTEXTS` in `packages/config/src/help.ts` (contextual `?` icons in the UI).

## Visibility rules

| Visibility | Who sees it |
|---|---|
| PUBLIC | everyone, also without login |
| SIGNED_IN | any signed-in user |
| RESTRICTED | users whose role is in `roles` **or** who hold any of `permissions` (assistant teachers count as teachers) |

Only `PUBLISHED` articles are ever returned by the public endpoints. Drafts, archived and not-permitted articles return 404 by list, search, slug and context lookups alike.

## Commands

| Command | What it does |
|---|---|
| `pnpm docs:import [--dry-run]` | Creates missing categories/articles as PUBLISHED; updates repo-owned articles; never overwrites articles edited in the admin UI |
| `pnpm docs:generate [--check]` | Regenerates `docs/technical/generated/*` (roles/permissions, notification matrix, endpoints, models, article index) |
| `pnpm docs:manuals [--only=teacher] [--no-pdf]` | Builds `docs/manuals/files/<manual>.<en|si>.{pdf,docx,md}`. PDF needs Chrome or Edge (`CHROME_PATH`); Noto Sans Sinhala is embedded and shaped by Chrome |
| `pnpm docs:check` | CI checks: parity, slugs, metadata, references, links, screenshots, generated docs current |

## Manual downloads

Manuals are served only by `GET /api/v1/help/downloads/:file`. Public manuals are open; every other manual needs a signed-in user whose role is in the manual's audience (`MANUALS` in `packages/config/src/help.ts`), or `docs.manage`. Anonymous requests for a restricted manual get 401, other users 404. Set `HELP_MANUALS_DIR` if the files are not at `docs/manuals/files`.

## Admin editing

`/admin/documentation` (permission `docs.manage`): drafts, publish (both languages required), archive, categories, ordering, tags, keywords, roles, permissions, related articles, preview, and revisions with restore. Every change writes a `HelpArticleRevision` and an audit log entry (`help.article_*`, `help.category_*`).

## Onboarding

Per-role tours are stored in `OnboardingState` (one row per user and role) through `GET/PUT /api/v1/me/onboarding`. The tour only links to screens; it never changes records.
