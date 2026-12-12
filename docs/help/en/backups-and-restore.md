---
title: Backups and restore
summary: Create, verify and download encrypted database backups; how restore works.
category: administration
kind: ARTICLE
visibility: RESTRICTED
permissions: [backups.manage]
order: 13
tags: [backup, security]
keywords: [backup, restore, download, verify, උපස්ථ]
related: [integrations]
manuals: [super-admin]
---
# Backups and restore

Open **System → Backup and restore** (*manage backups* permission, super administrator by default).

- **Create backup** makes an encrypted copy of the whole database. Each file has a SHA-256 checksum.
- When object storage is connected and tested, each backup is copied to private permanent storage and checked. The newest copies are kept (14 by default). Without object storage, backups stay on the server only until the next update, so **download each one straight away**.
- **Verify backup** decrypts the file in memory and checks it is a complete database dump. No plain copy is written to disk.
- **Download backup** gives the encrypted file. Only someone holding the server's encryption key can restore it.

## Restore

Restoring is deliberately **not** available in the web pages, so a click can never overwrite live data. A system administrator restores with `scripts/backup/restore.mjs`. A restore drill (`scripts/backup/restore-drill.mjs`) restores into a temporary local database, checks every link between tables and compares row counts, then removes it. See the technical *Backup and disaster recovery* guide.

> **Warning** Keep the encryption key (`APP_ENCRYPTION_KEY`) safe and separate from the backups. Without it no backup can be restored.
