# Access checks

Require role permission and object scope on each class, session and student operation. Exercise an assigned and an unrelated teacher, a verified guardian and a different child. Confirm revoked assignments stop working. Keep correction history append-only.

Use the current card secret to verify digital signatures. Confirm expired codes and codes issued before card replacement fail. Keep QR values, meeting links and contact details out of logs and screenshots.

A YouTube unlisted URL can be copied and shared after playback. Application checks can restrict who obtains the URL through the LMS. Revoking LMS access cannot revoke a copied link. Use private storage with short-lived authorization for restricted recordings.

Controls in the code: [technical/SECURITY.md](technical/SECURITY.md). Who may do what: [role matrix](technical/generated/roles-permissions.md). Open points: [audit report](AUDIT_REPORT.md#known-limits).
