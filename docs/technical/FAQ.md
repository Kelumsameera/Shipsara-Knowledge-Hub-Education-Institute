# Technical FAQ

> **සිංහල සාරාංශය:** සංවර්ධකයින් සඳහා නිතර අසන ප්‍රශ්න.

**Do I need Redis?** No. The worker queues on PostgreSQL rows.

**Where do I add a user-facing string?** Both `packages/i18n/src/en.ts` and `si.ts`; a test enforces key parity.

**How do I add a permission?** Add it to `packages/config/src/index.ts`, grant it to roles there, re-seed, run `pnpm docs:generate`.

**How do I add a help article?** Add `docs/help/en/<slug>.md` and `docs/help/si/<slug>.md`, run `pnpm docs:check` and `pnpm docs:import`. Or write it in `/admin/documentation`.

**Can I put HTML in help articles?** No. All HTML is escaped; use Markdown.

**Why is my endpoint public?** Only routes marked `@Public()` are. Everything else needs a session.
