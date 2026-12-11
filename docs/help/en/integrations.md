---
title: Integrations
summary: Connect SMS, email, Zoom, PayHere and object storage safely.
category: administration
kind: ARTICLE
visibility: RESTRICTED
permissions: [integrations.manage]
order: 11
tags: [integrations, settings]
keywords: [integration, sms, smtp, zoom, payhere, storage, r2, ඒකාබද්ධ]
context: [settings.integrations]
related: [notification-settings, online-classes, backups-and-restore]
manuals: [super-admin]
---
# Integrations

Open **Settings → Integrations**. Only users with the *manage integrations* permission (by default the super administrator) can open it.

| Integration | Used for | Without it |
|---|---|---|
| SMS (Notify.lk) | Parent SMS, invitations | Messages are written to the worker log and marked *Logged (not sent)*. |
| Email (SMTP) | Account and notification emails | Emails are only written to the worker log. |
| Zoom | Online class meetings and recordings | Online classes use clearly marked development links. |
| PayHere payments | Online fee payments | Online payment is off; students pay at the office. |
| Object storage (R2, B2 or S3-compatible) | Lesson videos and backup copies | Video uploads stay off on the live site. |

## Saving secrets

Secret keys are **encrypted** when saved. They are never shown again and never sent to the browser. To keep a saved secret, leave the field empty; type a new value to replace it.

## Testing

Use **Test connection**. Storage runs a full check (write, read, partial reads, signed links, privacy, multipart upload, CORS and delete) and uploads stay off until it passes. PayHere cannot be tested automatically: make a sandbox payment to confirm. Keep **Test (sandbox) mode** on until a real end-to-end test succeeds.

Every change is written to the audit log with secrets removed.
