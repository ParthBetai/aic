# Access table (v1)

Access is closed by default and enforced in PostgreSQL via Row Level Security (`ENABLE` + `FORCE` on every table), two separate unprivileged roles (`aic_app` and `aic_auth`, both `NOBYPASSRLS`), and column-level triggers. The UI hides controls for usability only; it is never the access boundary.

## Database runtime roles

- **`aic_app` (`DATABASE_URL`)**: Executes all signed-in domain requests inside a transaction with transaction-local `app.user_id`. Blocked from `auth_otp_codes`, `auth_mfa`, and `auth_rate_limits`.
- **`aic_auth` (`DATABASE_AUTH_URL`)**: Executes pre-auth OTP, invitation lookup/acceptance, TOTP enrollment/verification, session lookup/creation, and hashed IP rate-limit updates. Blocked from reading `startups`, `startup_finances`, `sessions`, `session_notes`, `next_actions`, `data_requests`, and `audit_log`.
- **`aic_owner` (`DATABASE_ADMIN_URL`)**: Never used by the running app; used only by the named background jobs, CLI migrations, rollback, the RLS policy guard, and local/test seed scripts.

## Role access matrix

| Record | Admin | Portfolio manager | Mentor | Founder |
| --- | --- | --- | --- | --- |
| Startup record | View and edit all | View and edit the ones they manage | View assigned (`active`) | View own; edit `synopsis` and `product_status` only |
| Cohort, stage, vertical | Edit | Edit for managed startups | View assigned | View own |
| Revenue and funding (`startup_finances`) | View and edit all | View and edit managed | View only as active **anchor** mentor; specialists never | View and edit own |
| Mentor profiles | View and edit all | View all | View and edit own | View own active mentors |
| Anchor assignments | Create, edit, end | View for managed startups | View own | View own |
| Specialist requests | Approve or decline | Create, view, propose mentor | View once invited (need, stage, vertical only until accepted) | Create and view own; withdraw open own |
| Sessions | View and edit all | Create and edit managed | View own; update `status` only | View own |
| Notes and next actions | View and edit all | View and edit managed | Create and edit for own sessions; note text and date only for 30 days after assignment ends | View own; mark own actions done |
| Dashboard and report | All startups | Managed startups | Own sessions | Own sessions |
| Phone numbers (`contact_phones`) | View | View managed only with granted `phone_reminders` consent | View and edit own | View and edit own |
| Email addresses (`contact_emails`) | View and edit all | Own only | Own only | Own only |
| Accounts and roles | Invite, change, close, reset second step | None | None | None |
| Own data and consents | View and change own; read others' to answer a data request | View and change own | View and change own | View and change own |
| Data request queue | View and act | Own requests | Own requests | Own requests |
| Audit log | View only (immutable, content-free) | None | None | None |
| Internal auth tables (`auth_otp_codes`, `auth_mfa`, `auth_rate_limits`) | `aic_auth` only | None | None | None |

## Enforcement notes

- "Active" means `assignment_is_live()`: the status is active and the last day has not passed in India.
- Portfolio managers see their own part of a mentor's load, so the number of startups they anchor is shown to admins only.
- `session_clashes()` runs for staff only and never names the other startup. `session_recipients()` can be called only by `aic_auth`, to send link-only emails.
- Mentors may change only a session's outcome and a suggested new time. Sessions, notes and actions check the sender again on every request.

- Specialist invitations: `my_invitations()` gives an invited mentor the need, stage and vertical and no startup name. Accepting works only while AIC still wants that mentor. `mentor_workload()` answers staff only; `request_recipients()` can be called only by `aic_auth`.
- Reminders: a portfolio manager may add a `nudge:` row for a session they manage and read what was sent about it. Timed reminders (`notes:`) are written only by the background job.
- A closed account (`profiles.status = 'closed'`) is visible to admins only, on every page and in every query.
- `retention_periods()` tells any signed-in person how long each kind of record is kept. The table and the clean-up history are for admins.
- Fields are guarded as well as records. `session_changes` and `startup_stage_history` are written by triggers alone. A portfolio manager plans a session only in their own name and as planned, and a session keeps its mentor. Notes keep who wrote them and when. A request starts undecided, and only an admin changes one that was declined, withdrawn or accepted. The app can end a sign-in and nothing else about it. Audit entries carry the name of the person signed in, and no profile can be deleted.
- Nobody changes another person's consents, an admin included. A published notice cannot be changed or deleted. Only the clean-up job removes them.
- The Progress page is open to all four roles and reads only what the rows above allow. A founder sees that AIC is looking for a mentor, and the name only once that mentor has said yes (`tests/unit/journeys.test.ts`, `tests/e2e/journeys.spec.ts`).
- `last_cohort_day()` tells a person, or an admin, when the last cohort they were part of ends. It names nothing. `hold_request()` makes a mentor's answer and a change of mentor wait for each other.
- `take_attempt()` counts tries per person for speech, downloads, saved reports and invitations.
- The background jobs in `src/jobs/` use `aic_owner`. The running app never does.
- `npm run test:db` runs a 620-check matrix (`tests/db/access-matrix.test.ts`: 31 tables × 5 actors × 4 actions) plus `tests/db/other-startups.test.ts`, in which nine people each try to read, add, change and delete every record of startups that are not theirs, and targeted field-trigger, anchor-limit, MFA replay/reset, IP rate-limit, and content-free audit tests.
- `npm run db:check-rls` verifies every table in `public` has `ENABLE + FORCE ROW LEVEL SECURITY` and explicit policies for `SELECT`, `INSERT`, `UPDATE`, and `DELETE`, that both `aic_app` and `aic_auth` remain unprivileged, and that the owner of the access functions can look past row level security.
