# Sipsara system map

```mermaid
flowchart LR
  Web[Next.js] --> API[NestJS]
  Expo --> API
  API --> DB[(PostgreSQL via Prisma)]
  API --> Storage[Private object storage]
  DB --> Outbox[Outbox consumer]
  Outbox --> Providers[Email, SMS and push]
  Outbox --> DB
```

Web and mobile use /api/v1. The API records business events in the database transaction. Worker loops poll queued events and deliveries and run scheduling tasks. The API can host an embedded worker when a dedicated heartbeat is absent. Sleeping web instances cannot guarantee a scheduling interval. See [deployment checks](DEPLOYMENT_GUIDE.md).
