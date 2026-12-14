# Integration checks

- [Object storage](object-storage.md) requires a verified configuration. Confirm private reads, ranges and expiry with synthetic media and test persistence after restart. Inventory existing files before planning any migration.
- Zoom requires a sandbox account for meeting creation, update and cancellation. Check separate host and attendee access. Never put meeting URLs in test reports.
- Use sandbox PayHere callbacks. Verify signature, order, amount, currency and duplicate handling before reconciling the receipt.
- Use test-only recipients for mail relay and SMS. Compare outbox, delivery history and provider receipt. A local adapter result alone cannot establish delivery.

See [settings help](help/en/integrations.md).
