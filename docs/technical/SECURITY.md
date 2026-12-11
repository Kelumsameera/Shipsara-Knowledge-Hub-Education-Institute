# Security

> **සිංහල සාරාංශය:** සෑම endpoint එකක්ම `@Public()` නොවේ නම් පිවිසුම අවශ්‍යයි. අවසර සහ වස්තු මට්ටමේ පරීක්ෂා දෙකම කෙරේ. රහස් සංකේතනය කර ඇති අතර කිසි විටෙක සේවාදායකයට ආපසු නොයවයි.

- **Authentication:** argon2id password hashes; httpOnly cookies (`Secure` in production, `SameSite=Lax`) or Bearer tokens. The API refuses to start in production with a placeholder `JWT_SECRET`.
- **Authorisation:** global AuthGuard; `@RequirePermissions` from the catalogue in `packages/config` ([generated/roles-permissions.md](generated/roles-permissions.md)); object-level `AccessService.assertStudent/assertClass` and branch scope against IDOR.
- **Secrets:** integration secrets encrypted with AES-256-GCM (`APP_ENCRYPTION_KEY`), never returned to clients; `redact()` strips secrets from audit data.
- **Audit:** sensitive actions call `audit()` (including all Help Center edits).
- **Content:** help Markdown is escaped before a whitelist of tags is produced; only http(s), mailto, tel and relative links are allowed; external links get `rel="noopener noreferrer nofollow"`.
- **Headers and limits:** `helmet()`; 300 requests/minute throttling.
- **Files:** private object storage via short-lived presigned URLs; restricted manual downloads are `Cache-Control: private, no-store`.
- Report vulnerabilities privately to the system owner; do not open public issues.
