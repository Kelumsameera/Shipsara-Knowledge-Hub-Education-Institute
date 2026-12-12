---
title: Invoices and class fees
summary: Create monthly class invoices, read invoice statuses and understand fee reminders.
category: finance
kind: ARTICLE
visibility: RESTRICTED
permissions: [finance.read]
order: 10
tags: [finance, invoices]
keywords: [invoice, fee, monthly, overdue, due, ඉන්වොයිසිය, ගාස්තු]
context: [finance.invoices]
related: [recording-payments, refunds]
manuals: [finance, admin, super-admin]
---
# Invoices and class fees

Open **Invoices**. You see invoices for students in your branch scope. All amounts are stored in whole cents and shown in rupees.

## Monthly class invoices

1. Open **Finance → Finance overview** and find **Create monthly class invoices**.
2. Pick the **month** and choose **Create invoices**.
3. One invoice is created per active enrolment in a class with a monthly fee, using the class's monthly fee. Invoices that already exist are skipped, so running it twice is safe. The result shows how many were created and how many already existed.

Invoice numbers follow the format in **Settings → Finance** (default `INV-{YYYY}-{SEQ6}`).

## Statuses

| Status | Meaning |
|---|---|
| Unpaid | Issued, nothing paid yet. |
| Part paid | Some payments applied; a balance remains. |
| Paid | Fully paid. |
| Void | Cancelled; not owed. |
| Refunded | A refund was processed. |

## Messages

- When an invoice is issued, the student and verified parents get an app/push message (and email where available).
- Overdue invoices (unpaid after the due date) produce **one fee reminder per invoice per week**.

Discount codes are created in **Discounts**. They cannot be edited after creation, so every use stays traceable.
