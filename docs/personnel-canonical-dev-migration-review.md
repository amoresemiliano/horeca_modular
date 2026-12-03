# Personnel DEV migration review

Target only the staging project `vmxjqwlfwnphorthhcwu`. Do not run these files against production. No remote schema or data was changed by this branch.

The proposed forward-only sequence is:

1. `20261203000000_personnel_recurring_dev_compatible.sql`
2. `20261203001000_personnel_push_final_reminders.sql`
3. `20261203002000_personnel_hr_salary_guard.sql`

These files extend the existing Personnel foundation and do not delete Personnel data. The recurring wrapper delegates current actions and capability-filtered snapshots to the existing DEV command; its new write actions require unit scope plus schedule view and manage capabilities. HR payroll operations and payroll history additionally require `sensitivedata.salaries.read`.

**Not ready to apply.** A read-only inspection of staging on 2026-12-03 found the four historical HR migrations already recorded, the HR payroll table and private bucket present, and the HR leave reminder wrapper present. Recurring rules and exceptions were absent, and the live Personnel command contained the granular schedule check. The HR admin function lacked the separate salary check; all three exact anchors for the proposed patch matched. The ledger did not list the granular schedule migration even though the live command contained that check. Verify the remaining function definitions, schema and migration history before execution and resolve that ledger discrepancy. The new SQL intentionally fails when its expected objects or HR function anchors differ; it does not recreate the existing HR tables or bucket.

The PostgreSQL tests use an ephemeral synthetic database, not a copy of the live staging schema. Successful local tests do not establish deployed provider secrets, cron configuration, push delivery or a safe live migration. After review, apply only to the verified staging target through the project's normal migration process, in order; then perform tenant-isolation, capability, private storage, device activation, payroll and push UAT with synthetic data. Do not deploy or migrate production.
