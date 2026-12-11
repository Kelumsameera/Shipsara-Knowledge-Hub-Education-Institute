---
title: Users, roles and branch scope
summary: How roles, permissions and branches decide what each person can see and do.
category: administration
kind: ARTICLE
visibility: RESTRICTED
permissions: [users.read, roles.manage]
order: 12
tags: [users, roles, security]
keywords: [user, role, permission, branch, audit, පරිශීලක, භූමිකාව]
related: [integrations, documentation-management]
manuals: [admin, super-admin]
---
# Users, roles and branch scope

## Roles and permissions

Each user has one or more **roles**. A role is a set of **permissions** such as *read students* or *approve refunds*. The server checks permissions on every request; hiding a button in the browser is only for convenience.

The built-in roles are: super admin, institute admin, branch manager, academic coordinator, teacher, assistant teacher, accountant, receptionist, attendance officer, content manager, examination officer, support officer, student and parent. The full matrix of roles and permissions is in the technical documentation.

## Branch scope

A role can be given for **one branch** or for **all branches**. Users with a branch-limited role see only that branch's students, classes, attendance and payments. The working-branch picker in the top bar can only narrow your view, never widen it.

Teachers additionally see only the classes they teach (and sessions they cover). Parents see only their own verified children.

## Managing users

- **Users** lists accounts. Invite staff, assign roles and suspend accounts.
- **Roles** shows each role's permissions (*manage roles* permission).
- **Audit** lists sensitive actions with who, when and what changed. Secrets are always removed.

Administrators can be required to use two-step verification in **Settings → Security policy**.
