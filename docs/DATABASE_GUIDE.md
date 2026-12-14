# Database guide

PostgreSQL 17 through Prisma. [Schema](../packages/database/prisma/schema.prisma) · [Migrations](../packages/database/prisma/migrations) · [Model list](technical/generated/database-models.md)

## Core relations

```mermaid
erDiagram
  Branch ||--o{ Class : runs
  Class ||--o{ Enrollment : has
  Student ||--o{ Enrollment : joins
  Guardian ||--o{ StudentGuardian : "verified for"
  Student ||--o{ StudentGuardian : has
  Class ||--o{ ClassSession : holds
  ClassSession ||--o{ AttendanceEvent : "append-only"
  ClassSession ||--o{ AttendanceSummary : "current status"
  Student ||--o{ Visit : "practical or study"
  Student ||--o{ Invoice : owes
  Invoice ||--o{ PaymentAllocation : "settled by"
  Payment ||--o{ PaymentAllocation : "split into"
```

Only the main models are shown.

## Rules

- Money is an integer number of cents (LKR). Never use a float.
- Times are stored in UTC and shown in Asia/Colombo.
- Attendance events are never edited or deleted. A correction adds an event and updates the summary.
- A message to a person is written to `OutboxEvent` in the same transaction as the change.

## Changing the schema

1. Add a new migration. Never edit one that was applied.
2. Run it on an empty local database, then on a restored copy.
3. Take a backup and get the owner's approval before production. Then run `pnpm db:deploy`.

`20261218100000_institute_visits` only adds tables and columns. Its timestamp is earlier than `20261219090000_class_duration`, which may already be applied; so check `prisma migrate status` and rehearse on a restored copy first.

The test runner accepts only a local `skh_test` address and creates its own database for each run. Never give it a production address.
