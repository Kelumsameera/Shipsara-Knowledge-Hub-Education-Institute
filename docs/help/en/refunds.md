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

1. Open **Finance overview**, find the completed payment in the **Payments** list at the bottom of the page and choose **Request refund** beside it.
2. Enter the amount (not more than was paid) and the **reason**.
3. The request appears in **Refunds** with the status *Requested*.

## Approve or reject

A user with the *approve refunds* permission opens **Refunds** and chooses **Approve** or **Reject**. The system refuses a decision by the same person who made the request, and a request can be decided only once. Every request and decision is written to the audit log.

> **Important** The system records the approved refund; it does not move money. The office returns the money to the family by cash, bank transfer or the card machine. Follow the published refund policy: full refund when the student withdraws before the first session; a month that has already begun is not refunded.
