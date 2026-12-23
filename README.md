# AIC Workspace (v1)

Mentoring portal for AIC incubator programmes. Built with Next.js 16 (App Router, SSR by default), TypeScript in strict mode, and PostgreSQL 17 with Row Level Security.

## Local setup (under 15 minutes)

Prerequisites:
- Node.js 22.12+ (tested on Node 24.19.0)
- PostgreSQL 17 (either via Docker Compose or local PostgreSQL 17 binaries)

1. Install dependencies:

   ```sh
   npm install
   ```

2. Copy environment defaults:

   ```sh
   cp .env.example .env.local
   ```

   On Windows PowerShell: `Copy-Item .env.example .env.local` (and use `npm.cmd` if PowerShell script execution is disabled).

3. Start PostgreSQL (Docker Compose):

   ```sh
   docker compose up -d postgres mailpit
   ```

   Without Docker/WSL on Windows, point `DATABASE_ADMIN_URL` and `DATABASE_URL` in `.env.local` to a local PostgreSQL 17 instance with database `aic_workspace` and owner role `aic_owner`.

4. Apply migrations, verify RLS policy coverage, and load invented test data:

   ```sh
   npm run db:migrate
   npm run db:check-rls
   npm run db:seed
   ```

5. Run all checks and database tests:

   ```sh
   npm run check
   npm run test:db
   ```

6. Start the development server:

   ```sh
   npm run dev
   ```

## Local dev routes (blocked in production)

- `/dev/ui` — Every base UI part in English and Hindi across states.
- `/dev/inbox` — Local email catcher when `EMAIL_TRANSPORT=file` (writes JSON to gitignored `.local-inbox/`).

## Seeded test accounts (local/test only)

Never load `db/seed.sql` outside local or test environments. All addresses use `.invalid` so mail cannot leave the machine:

- Admin: `admin@aic.test.invalid` (requires authenticator TOTP step)
- Portfolio manager 1: `pm1@aic.test.invalid` (requires authenticator TOTP step)
- Portfolio manager 2: `pm2@aic.test.invalid` (requires authenticator TOTP step)
- Anchor mentor: `sunita@aic.test.invalid`
- Specialist mentor: `meera@aic.test.invalid`
- Founder (startup 1): `farhan@aic.test.invalid`

## Documents

- [DECISIONS.md](DECISIONS.md) — Architectural decisions and package justifications.
- [docs/ACCESS_TABLE.md](docs/ACCESS_TABLE.md) — Role access matrix and enforcement details.
- [docs/BREACH_RESPONSE.md](docs/BREACH_RESPONSE.md) — Draft breach response note with placeholders pending AIC review.

## Marked placeholders waiting on AIC

- `[AIC organisation name]`
- `[AIC contact email]`
- `[AIC sender email]`
- `[AIC Grievance Officer name and email]`
- `[Data Protection Board of India reporting link]`
