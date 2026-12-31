# PIN-first PWA — Taquería Maravillas (staging only)

## Deployment safety
- Only `feature/pwa-install-button` Preview and Supabase staging `vmxjqwlfwnphorthhcwu` are in scope. Do not promote this branch or run a migration in production.
- `20261231195307_personnel_pwa_pin_login.sql` was applied on staging and recorded by Supabase. It does not configure a tenant. A single explicitly authorized synthetic organization/unit must populate `personnel_private.pwa_scope`; no real employee data or production configuration may be used.
- Staging preview origin must be the exact configured origin. The six backend variables already exist per branch. Existing admin UI additionally requires its existing staging Vite auth configuration.
- Device enrollment is automatic on the first successful use of a newly issued PIN within 24 hours. One private HttpOnly cookie, one employee and credential revision; replacement/revocation requires PIN reset. This preserves a bounded enrollment window and throttles public four-digit guesses without a manual mobile activation link.
- No PIN, hash, service token, or tenant identifier is returned to the mobile client. Identification returns first name, timezone and launch grants. No attendance is written until the explicit Fichar action.
- PWA punch is gated by the installed login attempt budget before the original device punch transaction; separate cookie cannot authorize HR/legacy admin APIs. Existing HR/reminder APIs are unchanged and are not offered by this simplified PIN screen.
- Permission links launch the existing Compra/Finanzas/Personal destinations; destination authentication/authorization remain independent.
- Login and enrollment do not grant access to the management portal. Administration of additional menu grants requires the existing authenticated Personnel employee-manage capability and configured unit.

## Tests completed on staging, transaction rollback
Server-only SQL smoke tests using a synthetic fixture verified identification/grants, no implicit punch, one binding per credential revision, returning PIN login, entry with 5-minute variance, idempotent retry, PIN revision revocation, exit with -7-minute variance. Each fixture was rolled back; no real employee records changed. SQL execution impersonated the trusted verification result; HTTP unit tests check the scrypt gate and response boundaries. Full real-browser/device installation, live PIN validation and entry/exit are still required. Browser-native installation is platform-dependent; iOS uses Share > Add to Home Screen.

## UAT after scope authorization
1. Create only synthetic test employees in the configured staging unit and issue PINs from the authenticated Personnel admin; optionally assign Compras / Finanzas / Personal in the employee summary.
2. Install from the feature Preview on Android Chrome or Safari on iOS. Open; verify keypad only, no old activation request.
3. Enter the issued PIN within 24 hours; confirm the identity and menu, with no attendance change.
4. Press Fichar, verify the persisted IN. Reopen and validate PIN, then press Fichar after duplicate guard; verify persisted OUT.
5. Check the actual timezone, variance, no-schedule copy and grants for at least two employees. Verify modules still require their own authorization; check PIN reset invalidates the mobile cookie.
6. Never promote Preview before the full UAT and explicit authorization.
