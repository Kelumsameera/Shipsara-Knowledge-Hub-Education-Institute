---
title: Taking attendance
summary: Open attendance for a session, mark students, and understand the statuses.
category: attendance
kind: ARTICLE
visibility: RESTRICTED
permissions: [attendance.scan, attendance.read]
order: 10
tags: [attendance]
keywords: [attendance, present, absent, late, පැමිණීම, නොපැමිණීම]
context: [attendance.mark]
related: [qr-scanning, attendance-corrections, substitute-teachers]
manuals: [teacher, admin, super-admin]
---
# Taking attendance

Open **Scan Attendance**. Only today's sessions in your scope are listed. (The **Attendance** or **Live monitor** page only shows today's counts.) Teachers see their own classes and sessions they cover as a substitute.

## Steps

1. **Choose the class** and select **Open attendance**.
2. Scan QR codes (see [QR scanning](qr-scanning)) or use **Manual marking** when a student has no card or the QR cannot be read. Each manual mark is recorded with your name.
3. Students who were not checked in are marked **Absent** automatically when you close attendance, and their families are told then. Only staff with the *correct attendance* permission see **Mark absent**; it needs a reason of at least 3 characters.
4. Select **Close attendance** when the class ends.

## Manual attendance

Open **Attendance → Manual attendance** and choose the class. Its enrolled students appear at once.

1. Press **P** (present), **A** (absent), **L** (late) or **E** (excused) for each student. **Mark All Present** marks the whole class.
2. Use **⋮** for arrival and departure times, and the speech bubble for a note.
3. Press **Save Attendance**. If the class has no session on the timetable that day, set the class time first; saving records it.
4. Press **Finalize Session** when the class ends.

P, A, L and E do not send arrival or departure messages. Recording a time does, when the notification box is ticked.

## Statuses

| Status | Meaning |
|---|---|
| Present | Checked in on time. |
| Late | Checked in after the start time plus the grace period (default 10 minutes, set in **Settings → Attendance**). |
| No check-out | Checked in but never checked out. |
| Absent | Not checked in, or marked absent. |

## Messages to families

- Check-in and check-out: verified parents who have a portal account get an SMS and an app/push message automatically, and an email if the account has an email address; the student's own account gets an app/push message (no SMS).
- Absent: the student and parents are told in the same way.

Attendance records are never overwritten. To fix a mistake use [Attendance corrections](attendance-corrections).
