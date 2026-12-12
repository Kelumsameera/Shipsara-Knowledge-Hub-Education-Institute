---
title: Managing Help Center articles
summary: Write, translate, publish and archive Help Center articles, with revisions and audit.
category: administration
kind: ARTICLE
visibility: RESTRICTED
permissions: [docs.manage]
order: 14
tags: [documentation, help]
keywords: [documentation, article, publish, draft, translation, ලේඛන, ලිපි]
related: [welcome]
manuals: [admin, super-admin]
---
# Managing Help Center articles

Open **Website → Documentation**. You need the *manage documentation* permission (super admin, institute admin and content manager by default).

![The Documentation page](/help-media/admin-documentation.en.png)

## Writing an article

1. Choose **New article**. Enter a unique **slug** (lowercase letters, numbers and dashes; it becomes the web address).
2. Write the title, summary and body in **English and Sinhala**. Bodies use Markdown: headings (`#`), lists, tables, links, `**bold**`, notes (`> **Note**`) and images. Raw HTML and scripts are never rendered; the preview shows exactly what readers will see.
3. Choose the **category**, **type** (article, FAQ or release note), **order**, **tags**, **search keywords** and **related articles**.
4. Choose **visibility**:
   - *Public*: anyone, without signing in.
   - *Signed-in users*: any account.
   - *Restricted*: only the roles and/or permissions you tick.
5. Optionally tick screens under **Screens that open this article (?)**; the (?) button on those screens then opens it.

New articles are saved as **drafts**. Drafts and archived articles are never shown in the Help Center, in search or through direct links.

## Publishing, archiving and revisions

- **Publish** needs both the English and the Sinhala body.
- **Archive** removes an article from the Help Center without deleting it. **Move to draft** hides it for more work.
- Every save creates a **revision**. Open *Revisions* to restore an earlier version (this creates a new revision).
- Every create, edit, publish, archive and restore is written to the audit log.

Articles shipped with the system come from `docs/help/` in the repository and are imported with `pnpm docs:import`, which never overwrites an article an administrator has edited.
