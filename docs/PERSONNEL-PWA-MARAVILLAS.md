# Taquería Maravillas — PWA portal, first UI increment

This isolated preview changes only the standalone PWA. It does not promote DEV or apply migrations.

- Brand assets are converted directly from the supplied Taquería Maravillas logo, with the original emblem as a maskable icon. Keep the existing PWA manifest id, start URL and scope; existing installs may need time to update metadata or reinstall.
- Welcome screen shows the brand and numeric PIN keypad only on activated devices; browser install remains available. HR and reminders are moved out of the initial keypad view, retaining their existing separate PIN validation.
- Four digits populate an explicit Fichar confirmation state. **This is not yet a validated sign-in.** The existing server verifies the PIN and commits attendance only on the deliberate Fichar click. No admin module links, granted permissions, schedule variance or first-device enrollment are claimed by this increment.
- PIN remains transient in component state, never written to persistent storage. Existing idempotency UUID handling, device activation and revoke gates remain. Users can change PIN or close the result. No synthetic punch must be submitted to the real business.
- A genuine PIN sign-in separate from a punch requires a minimal identity-only trusted DB operation: the existing prepare operation returns only a secret hash and an attempt permit; execute commits attendance, while HR snapshot is unrelated and must not be reused as a login. A future reviewed DB change should return only revalidated identity and explicit employee portal grants, then preserve the existing punch transaction. The common-link first-device enrollment needs its own narrowly scoped, expiring and throttled flow.

Acceptance: verify 360–430px clean keypad, native Android install/manual Safari instructions, new icon, and synthetic browser assertion that typing a four-digit PIN does not make a punch call; explicit Fichar commits exactly one request. Existing HR/reminder endpoints remain protected. Test real Android install only after production-safe release; do not promote preview environment configuration.
