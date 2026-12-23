# Access table (v1)

Access is closed by default and enforced in PostgreSQL via Row Level Security (`ENABLE` + `FORCE` on every table), least-privilege role `aic_app` (`NOBYPASSRLS`), and column-level triggers. The UI hides controls for usability only; it is never the access boundary.

| Record | Admin | Portfolio manager | Mentor | Founder |
| --- | --- | --- | --- | --- |
| Startup record | View and edit all | View and edit the ones they manage | View assigned (`active`) | View own; edit `synopsis` and `product_status` only |
| Cohort, stage, vertical | Edit | Edit for managed startups | View assigned | View own |
| Revenue and funding (`startup_finances`) | View and edit all | View and edit managed | View only as active **anchor** mentor; specialists never | View and edit own |
| Mentor profiles | View and edit all | View all | View and edit own | View own active mentors |
| Anchor assignments | Create, edit, end | View for managed startups | View own | View own |
| Specialist requests | Approve or decline | Create, view, propose mentor | View once invited | Create and view own; withdraw open own |
| Sessions | View and edit all | Create and edit managed | View own; update `status` only | View own |
| Notes and next actions | View and edit all | View and edit managed | Create and edit for own sessions; read own authored note for 30 days after assignment ends | View own; mark own actions done |
| Dashboard and report | All startups | Managed startups | Own sessions | Own sessions |
| Phone numbers (`contact_phones`) | View | View managed only with granted `phone_reminders` consent | View and edit own | View and edit own |
| Email addresses (`contact_emails`) | View and edit all | Own only | Own only | Own only |
| Accounts and roles | Invite, change, close | None | None | None |
| Own data and consents | View and change own | View and change own | View and change own | View and change own |
| Data request queue | View and act | Own requests | Own requests | Own requests |
| Audit log | View only (immutable) | None | None | None |
| Internal auth tables (`auth_otp_codes`, `auth_mfa`, `auth_rate_limits`) | Server jobs only | None | None | None |

## Key enforcement notes

- Every query executed on behalf of a signed-in user runs inside `withUserDb(userId, fn)` as `aic_app`.
- Changing a profile's `role` or setting `status = 'closed'` revokes all `auth_sessions` in the same database transaction via `trg_profiles_revoke_sessions`.
- Ending a mentor assignment sets `ended_at = now()` automatically and drops `startups`, `startup_finances`, and `sessions` access immediately. Only the mentor's own authored `session_notes` remain readable for 30 days.
- `npm run db:check-rls` fails if any table in `public` lacks `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, or an explicit policy for `SELECT`, `INSERT`, `UPDATE`, and `DELETE`, or if `aic_app` gains elevated privileges.
