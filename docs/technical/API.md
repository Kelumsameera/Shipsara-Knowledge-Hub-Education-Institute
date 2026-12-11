# API

> **සිංහල සාරාංශය:** API එක `/api/v1` යටතේ ඇත. නිෂ්පාදන නොවන පරිසරවල Swagger ලේඛන `/api/docs` හි ඇත. සියලුම endpoint ලැයිස්තුව සහ අවශ්‍ය අවසර [generated/api-endpoints.md](generated/api-endpoints.md) හි ඇත.

- Base path: `/api/v1`. The web app proxies it same-origin through a Next.js rewrite.
- **OpenAPI / Swagger UI:** `/api/docs` when `NODE_ENV` is not `production` (start the API locally and open `http://localhost:4000/api/docs`).
- **Inventory:** [generated/api-endpoints.md](generated/api-endpoints.md) lists every route with `Public` or its required permissions. Regenerate with `pnpm docs:generate`.
- Auth: httpOnly cookie set by `POST /auth/login`, or `Authorization: Bearer <token>` (mobile).
- Errors: JSON `{ code, message }`; validation errors are 400, missing permission 403, objects outside your scope 404.
- Health: `GET /health/live`, `GET /health/ready` (includes the database).
- Rate limit: 300 requests per minute per client.
