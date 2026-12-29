# AIC Workspace (v1)

Mentoring portal for AIC incubator programmes. Built with Next.js 16 (App Router, SSR by default), TypeScript in strict mode, and PostgreSQL 17 with Row Level Security.

## One-command setup and start

Prerequisites:
- Node.js 22.12+ (tested on Node 24.19.0)
- PostgreSQL 17 running locally: `docker compose up -d postgres mailpit`, or your own server with the owner account and database created once:

```sql
CREATE ROLE aic_owner LOGIN SUPERUSER PASSWORD 'local_dev_owner_change_me';
CREATE DATABASE aic_workspace OWNER aic_owner;
```

On a hosted service without superusers, give `aic_owner` the `BYPASSRLS` attribute instead. The access rules look people up through functions that run as this account, so without it nobody sees anything. `npm run db:check-rls` says so if it is missing.

Run:

```sh
npm run setup
```

`npm run setup` copies `.env.example` to `.env.local` if missing, installs packages if `node_modules` is absent, applies migrations, checks RLS policies, loads invented test data (when not in production), and starts the development server.

On Windows PowerShell where script execution is disabled, use `npm.cmd run setup`.

## Database roles

The running application never uses `DATABASE_ADMIN_URL` or the table owner role:

- `DATABASE_URL` (`aic_app`): unprivileged (`NOBYPASSRLS`) role for all signed-in domain requests, strictly gated by PostgreSQL Row Level Security.
- `DATABASE_AUTH_URL` (`aic_auth`): separate unprivileged (`NOBYPASSRLS`) role limited to sign in (OTP), joining (invitations/consent/profile insert), second step (MFA), rate-limit buckets, session lookup/creation, and audit log inserts. It cannot read startups, finances, notes, or audit log contents.
- `DATABASE_ADMIN_URL` (`aic_owner`): used only by background jobs (`job`) and CLI scripts (`db:migrate`, `db:rollback`, `db:check-rls`, `db:seed`).

Every setting is explained in `.env.example`. At a public address the server stops at start-up when one is missing or unsafe, and names it. One to know: `SPEECH_SERVICE=test` always returns the same sample words. Use `off` where real people write notes, until AIC chooses a service.

## Finding your way

- `src/features/*`: rules and database reads for startups, mentoring, sessions and reports.
- `src/features/auth/guard.ts`: `requirePage()` and `userRoute()`, the only two ways a signed-in page or change is let in. `openRoute()` is for signing in, joining, the second step and signing out, and for an admin's invitations and second-step resets. Those routes check the person themselves.
- `src/app/(app)`: the pages, and `layout.tsx` with the frame around them. `src/app/api`: one route for each change.
- `src/features/journeys/board.ts`: what the Progress page shows, and which button fits which row.
- `src/components/ui/Panel.tsx` and `src/components/app/Guide.tsx`: a part of a page with the words that explain it, and the walkthrough that shows them on a first visit.

## Checks and tests

```sh
npm run check       # secret scan, rule scan, typecheck, lint, unit tests, DB tests (incl. 620-check matrix), build
npm run test:e2e    # Playwright browser tests (360px & 1440px, EN & HI, keyboard, axe-core). SAVE_SHOTS=1 also saves the pictures
npm run db:rollback # reverses applied migrations
npm run job reminders # sends the reminders that are due. Start it every hour; running it twice sends nothing twice
npm run job retention # counts what is old enough to remove, and removes nothing
npm run job retention -- --delete # removes it. Do not schedule this until AIC's legal adviser confirms the periods
npm run db:first-admin -- name@example.com # a new installation only: prints the first admin's invitation link
npm run db:prove-restore # backs up, restores into a new database, compares the two and removes the copy. Needs pg_dump on the PATH
```

Tests never touch the development database. The database tests clone `aic_test_template`, which is built on every run by migrating, seeding, rolling back and rebuilding. The browser tests use `aic_test_e2e` and a production build on port 3010 (plus a dev server on 3011 for `/dev/ui`).

`db:seed` refuses any database host that is not local (`127.0.0.1`, `localhost`, `::1`, `postgres`) or when `NODE_ENV=production`.

## Demo on Vercel

`vercel.json` makes every Vercel deployment a demo: invented people only, sign-in codes shown on the page, no second step, no emails, and a line at the top that says so. It needs one thing. In the Vercel project open Storage, add Neon in the Singapore region, connect it, and deploy again. The app runs in Singapore too, next to its database. `db/scripts/demo.ts` then prepares the database before each build and refuses one that holds other people. To start with fresh data, remove the database and connect a new one.

The real installation does not go this way. Delete `vercel.json` when the demo is over.

## Git commit hook (Windows and POSIX)

`npm run setup` turns the repository hook on. Never skip it with `--no-verify`.

`.githooks/pre-commit` automatically picks `npm.cmd` on Windows Git Bash (`MINGW`/`MSYS`/`CYGWIN`) and `npm` on Linux/macOS.

## Local dev routes (blocked in production)

- `/dev/ui` — Every base UI part in English and Hindi across states.
- `/dev/inbox` — Local email catcher when `EMAIL_TRANSPORT=file` (writes JSON to gitignored `.local-inbox/`).

## Seeded test accounts (local/test only)

All addresses use `.invalid` so mail cannot leave the machine:

- Admin: `admin@aic.test.invalid` (requires authenticator TOTP step)
- Portfolio manager 1: `pm1@aic.test.invalid` (requires authenticator TOTP step)
- Portfolio manager 2: `pm2@aic.test.invalid` (requires authenticator TOTP step)
- Anchor mentor: `sunita@aic.test.invalid`
- Specialist mentor: `meera@aic.test.invalid`
- Founder (startup 1): `farhan@aic.test.invalid`

## Documents

- [DECISIONS.md](DECISIONS.md) — Architectural decisions and package justifications.
- [docs/ACCESS_TABLE.md](docs/ACCESS_TABLE.md) — Role access matrix and enforcement details.
- [docs/hindi-review.csv](docs/hindi-review.csv) — Every Hindi text beside its English, for a fluent speaker to correct. `npm run hindi:list` writes it again.
- [docs/SECURITY.md](docs/SECURITY.md) — Security review, what to do before launch, backup and restore, and speed.
- One page for each role: [admin](docs/guides/admin.md), [portfolio manager](docs/guides/portfolio-manager.md), [mentor](docs/guides/mentor.md), [founder](docs/guides/founder.md).
- [docs/WRAP_UP_TEST.md](docs/WRAP_UP_TEST.md) — How AIC tests the wrap-up with five mentors.
- [docs/BREACH_RESPONSE.md](docs/BREACH_RESPONSE.md) — Draft breach response note with placeholders pending AIC review.

## Marked placeholders waiting on AIC

- `[AIC organisation name]`
- `[AIC contact email]`
- `[AIC sender email]`
- `[AIC Grievance Officer name and email]`
- `[Data Protection Board of India reporting link]`
- `[AIC incident lead name and phone]`
- `[AIC technical contact email]`
- `[AIC privacy notice placeholder]`
- `[AIC speech service]`
- `[Reason for keeping records, confirmed by AIC's legal adviser]`
