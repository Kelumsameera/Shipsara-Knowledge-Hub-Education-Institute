# API verification

Use /api/v1 as the prefix. See /api/docs in development for request schemas. Use an isolated test identity for account routes.

| GET | Access | Expected result |
|---|---|---|
| /health/live | public | Process answers |
| /health/ready | public | Database responds to SELECT 1 |
| /health/worker | settings.manage | Heartbeat plus queue totals |
| /health/system | settings.manage | Worker, database and integration indicators |
| /public/classes | public | Current published class records |
| /public/courses | public | Public catalogue |
| /me/children | signed-in guardian | Linked children |

For corrections POST /attendance/sessions/{sessionId}/correct with studentId, status and reason. Expect 204 on success. Check the append-only history. Never retry a denied correction as a different identity to bypass enrollment.

All routes with their permissions: [generated endpoint list](technical/generated/api-endpoints.md). Conventions: [technical/API.md](technical/API.md).
