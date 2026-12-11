---
title: Substitute teachers
summary: Assign another teacher to cover one session, and what the substitute can do.
category: classes-and-timetable
kind: ARTICLE
visibility: RESTRICTED
roles: [TEACHER]
permissions: [sessions.manage]
order: 13
tags: [substitute, timetable]
keywords: [substitute, cover, relief, ආදේශක]
context: [timetable.substitute]
related: [weekly-timetable, taking-attendance]
manuals: [teacher, admin, super-admin]
---
# Substitute teachers

A substitute covers **one session**, not the whole class.

## Assigning a substitute (staff with *manage sessions*)

> **Important** The web portal does not yet have a button to assign a substitute. The timetable shows an assigned substitute, but assigning one is currently done through the API: `POST /api/v1/sessions/{sessionId}/substitute` with `{"teacherId": "<teacher id>"}` (or `null` to remove). Ask your system administrator.

- The system refuses a teacher who already teaches another session at that time.
- Each change is written to the audit log. At present the system does **not** send a message to the substitute when they are assigned, so tell them directly.

## What the substitute sees and can do

- The session appears on the substitute's own timetable and in *My teaching*, marked as a substitute session.
- The substitute can open attendance and scan or mark students **for that session only**, within their branch.
- If the substitute is removed or replaced, they lose access immediately, even if attendance is already open. The regular teacher keeps access throughout.
