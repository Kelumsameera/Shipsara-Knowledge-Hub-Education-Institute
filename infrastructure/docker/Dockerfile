# Multi-target image for the Sipsara Knowledge Hub monorepo.
#   docker build -f infrastructure/docker/Dockerfile --target api    -t skh-api .
#   docker build -f infrastructure/docker/Dockerfile --target worker -t skh-worker .
#   docker build -f infrastructure/docker/Dockerfile --target web    -t skh-web .
#   docker build -f infrastructure/docker/Dockerfile --target migrate -t skh-migrate .
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@11.25.0 --activate
WORKDIR /app

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile
# The web build bakes the API rewrite target into its routes manifest.
ARG API_INTERNAL_URL=http://api:4000
ENV API_INTERNAL_URL=$API_INTERNAL_URL NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @skh/database generate \
 && for p in config validation types i18n database; do pnpm --filter "@skh/$p" exec tsc -p tsconfig.json; done \
 && pnpm --filter @skh/api build && pnpm --filter @skh/worker build && pnpm --filter @skh/web build

FROM build AS migrate
WORKDIR /app/packages/database
CMD ["sh", "-c", "npx prisma migrate deploy && npx ts-node prisma/seed.ts"]

FROM build AS api
ENV NODE_ENV=production PORT=4000 STORAGE_DIR=/data/storage
# pg_dump must match the server's major version (postgres:17) for in-app encrypted backups.
RUN apt-get update && apt-get install -y --no-install-recommends curl gnupg  && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | gpg --dearmor -o /usr/share/keyrings/pgdg.gpg  && echo "deb [signed-by=/usr/share/keyrings/pgdg.gpg] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list  && apt-get update && apt-get install -y --no-install-recommends postgresql-client-17  && apt-get purge -y curl gnupg && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /data/storage && chown node:node /data/storage
WORKDIR /app/apps/api
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:4000/api/v1/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]

FROM build AS worker
ENV NODE_ENV=production
WORKDIR /app/apps/worker
USER node
CMD ["node", "dist/main.js"]

FROM build AS web
ENV NODE_ENV=production PORT=3000
WORKDIR /app/apps/web
USER node
EXPOSE 3000
CMD ["npx", "next", "start", "-p", "3000"]
