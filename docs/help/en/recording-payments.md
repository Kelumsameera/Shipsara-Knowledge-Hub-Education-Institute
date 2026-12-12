---
title: Recording payments and receipts
summary: Record cash and bank payments at the office, verify bank transfers and print receipts.
category: finance
kind: ARTICLE
visibility: RESTRICTED
permissions: [finance.collect, finance.read]
order: 11
tags: [finance, payments, receipts]
keywords: [payment, cash, bank, receipt, verify, ගෙවීම, රිසිට්පත]
context: [finance.payments]
related: [invoices, refunds, paying-fees-online]
manuals: [finance, admin, super-admin]
---
# Recording payments and receipts

## Record a payment at the office

1. On **Finance** choose **Record a payment**.
2. **Find student** by name or student ID.
3. Enter the amount and choose the **method**: cash, bank transfer, card or other. For a bank transfer enter the **bank reference**.
4. Choose **Save payment**.

The payment is applied to the student's oldest open invoices first. Any amount left over is **kept as credit**. A receipt number is created (default format `RCT-{YYYY}-{SEQ6}`), and verified parents with an account receive a *payment received* message.

## Bank transfers

Transfers wait in **Bank transfers to verify** with the status *Being checked*. A user with the *verify payments* permission approves or rejects them after checking the bank statement.

## Online payments

Online payment through PayHere is not set up yet, so all fees are paid at the office. When it is set up, online payments will appear here automatically after PayHere confirms them.

## Receipts

In the **Payments** list select the receipt number, then choose **Print**. A bank transfer gets its receipt number only after it is approved.

## Daily totals

**Finance overview** shows *Collected today*, *Amount due*, *Open invoices*, *Bank transfers to verify* and *Refund requests*. **Financial reports** also shows *Collected today by method* and *Income by month*. Figures come only from recorded payments and invoices in your scope; nothing is estimated.
