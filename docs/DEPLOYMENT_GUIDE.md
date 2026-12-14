# Release gates

Follow [deployment setup](DEPLOYMENT.md) and [domain setup](DOMAIN_SETUP.md). Record the frontend and API revisions separately. Use a preview with an isolated API, database, media bucket and sandbox recipients. Confirm production canonical links use https://sipsara.com.

Verify readiness, then compare /health/worker twice at least 60 seconds apart with an authorized administrator. Require advancing poll and scheduler timestamps, bounded queue age and a completed synthetic job in preview. An invalid timestamp, a heartbeat older than two minutes or more than 30 seconds ahead is stale. Check for service sleep and a missing dedicated process.

Before promotion retain known-good deployment IDs. On regression restore compatible frontend and API revisions, recheck health and pause promotion. Database rollback and production deployment require separate approval.
