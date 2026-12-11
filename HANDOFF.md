# Handoff

- Substitute attendance uses current session assignment and branch scope. Session writes serialize with reassignment and are audited. Digital QR and append-only corrections passed regression checks.
- Isolated student and parent fixtures verify persisted scheduling and attendance notifications, localization, push preferences and recipient isolation. Student attendance uses in-app and test-adapter push without SMS. Substitute assignments currently have no notification trigger.
- All backend suites passed on Windows against an isolated PostgreSQL database and MinIO, including email, storage and backup restore. The old Windows crash and intermittent email login failure did not recur. Email fixture login errors now report HTTP status and error code.
- GitHub Actions reports that the account billing lock prevents jobs from starting. The production Render API is on the free plan with no dedicated worker. Production object storage and real provider delivery still need verification. Public Vercel navigation and all four local portal sign-ins were verified.
- Next verify worker restart and database reconnection under interruption, then run the complete substitute workflow on mobile and audit notification links, themes and accessibility.
