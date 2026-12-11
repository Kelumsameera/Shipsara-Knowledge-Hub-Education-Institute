---
title: Refunds
summary: Request a refund and have a second person approve it.
category: finance
kind: ARTICLE
visibility: RESTRICTED
permissions: [finance.refund.request, finance.refund.approve]
order: 12
tags: [finance, refunds]
keywords: [refund, reverse, approve, ආපසු]
context: [finance.refunds]
related: [recording-payments, invoices]
manuals: [finance, admin, super-admin]
---
# Refunds

Refunds always need **two different people**: one requests, another approves.

## Request a refund

1. Open the payment and choose **Request refund**.
2. Enter the amount (not more than was paid) and the **reason**.
3. The request appears in **Refunds** with the status *Requested*.

## Approve or reject

A user with the *approve refunds* permission opens **Refunds** and chooses **Approve** or **Reject**. The system refuses a decision by the same person who made the request, and a request can be decided only once. Every request and decision is written to the audit log.

> **Important** For card and PayHere payments, the money itself is returned in the PayHere merchant portal. The system records the approved refund; it does not move money.
