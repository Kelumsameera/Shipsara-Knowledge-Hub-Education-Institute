---
title: Creating a class
summary: Set up a class with its subject, teacher, fee and weekly times.
category: classes-and-timetable
kind: ARTICLE
visibility: RESTRICTED
permissions: [classes.manage]
order: 10
tags: [classes]
keywords: [class, create, fee, capacity, පන්තිය]
context: [classes.create]
related: [weekly-timetable, pause-and-resume-classes]
manuals: [admin, super-admin]
---
# Creating a class

Open **Classes** and choose **New class**. You need the *manage classes* permission.

## Fields

| Field | What to enter |
|---|---|
| Class code | Capital letters, numbers and dashes, for example `G10-MATHS-A`. Must be unique. |
| Class name | English, and Sinhala if available. |
| Subject, grade, academic year | Chosen from the lists kept in **Subjects**, **Grades** and **Years**. |
| Teacher, branch, classroom | The classroom is optional (online classes have none). |
| Class type | In person or online. |
| Student limit | When full, new applicants join the waiting list. |
| Monthly fee (Rs.) | Stored in cents; used for invoices. |
| Starts on / Ends on | The end date is optional. |
| Weekly class times | Add every day and time the class meets. You can change these later. |

## Clash checks

When you save, the system refuses a time that clashes with another class in the same **classroom**, the same **teacher**, or students who also attend another class at that time. The message names the clashing class code.

## After saving

Sessions for the next 21 days are added to the timetable for each weekly time. See [Weekly timetable](weekly-timetable).
