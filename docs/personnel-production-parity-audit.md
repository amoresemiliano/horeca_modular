# Personnel production parity: migration audit

This historical audit predates the staging metadata inspection and forward migrations in [the canonical DEV migration review](personnel-canonical-dev-migration-review.md).

Base: `312a5c6dd487728e2842128e7061c760d7a81188`. No migration has been applied or prepared for execution.

- `20261114090000_personnel_recurring_schedules.sql` supplies recurring rules, exceptions and materialization. It renames the current `personnel_admin_command` into a private foundation and installs a wrapper guarded by `personnel_admin_allowed`. Current DEV's `20261127010000_personnel_schedule_capabilities.sql` instead implements action-specific schedule permissions and capability-filtered snapshots. Applying the historical wrapper directly would change those semantics; a compatible forward-only design and tests are required before the feature can be ported.
- `20261115120000_personnel_push_final_reminders.sql` concerns reminders and depends on the recurring-schedule implementation. It is not needed for the partial UI changes in this branch and has not been cleared against current DEV.
- `20261116090000_personnel_hr_extensions.sql` introduces HR tables and commands. Its admin and leave-context functions use `personnel_admin_allowed`, which requires employee management rather than DEV's granular attendance/schedule permissions. Its effects on current visibility and tenant-authority behavior require a separate contract and security review.
- `20261116091000_personnel_hr_private_storage.sql` supports private HR document storage; `20261116092000_personnel_hr_push_bridge.sql` supports HR notifications; `20261116110000_personnel_hr_manager_create_and_payroll_delivery.sql` extends HR creation and payroll delivery. These depend on HR contracts and have not been cleared for DEV.

None of these historical files is an approved manual migration for this branch. The live staging schema and migration history were not inspected, so equivalence with any independently applied schema is unknown. Determine the actual staging state and review compatible forward migrations before enabling these features.
