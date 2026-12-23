# Decisions

## Architecture and stack

- **Pure PostgreSQL (`pg`) with RLS context instead of Supabase JS SDK**: AIC has not yet provisioned the Mumbai Supabase account. Using standard PostgreSQL 17 with `withUserDb(userId, fn)` setting transaction-local `app.user_id` as the unprivileged `aic_app` role (`NOBYPASSRLS`) works identically on local PostgreSQL and Supabase Mumbai, avoids vendor lock-in, and guarantees row-level security cannot be bypassed by browser credentials.
- **Role read from database inside `app_role()`**: `app_role()` queries `public.profiles` for `status = 'active'` inside Postgres rather than trusting a role claim from a cookie or session variable. Changing a role or closing an account revokes sessions via trigger and drops access immediately inside the same transaction.
- **PII split tables**: Email (`contact_emails`), phone (`contact_phones`), and financials (`startup_finances`) are isolated in dedicated tables so Row Level Security blocks unauthorized access at the row level instead of relying on application-layer column filtering.
- **Plain CSS custom properties + CSS Modules**: Section 8 defines an exact, flat 11-token colour palette and forbids default component library styling. CSS Modules keep client JS minimal and enforce tokens cleanly without Tailwind overhead.
- **Custom RFC 6238 TOTP in Node `crypto`**: Avoids adding unmaintained OTP libraries. Secrets are encrypted at rest with AES-256-GCM; recovery codes are HMAC-SHA256 hashed and single-use.
- **Local QR data URL (`qrcode.toDataURL`)**: Renders enrollment QR codes locally on the server as `data:image/png;base64,...` so `otpauth://` secrets are never sent to an external QR service and `dangerouslySetInnerHTML` is avoided.
- **Second step (MFA) mechanism**: Uses TOTP authenticator apps rather than SMS to avoid collecting extra personal phone data and avoid SMS provider fees.
- **Contact email visibility for portfolio managers**: Deny by default — only admins and the person themselves can read `contact_emails`. Server jobs send reminder emails directly.
- **Anchor mentor duration and count enforcement**: A 4th active anchor startup is hard-blocked with a PostgreSQL advisory transaction lock (`pg_advisory_xact_lock`). Anchor assignments outside 6–8 months require a written `override_reason`. Warning for fewer than 2 anchor startups will be surfaced in the Step 7 UI so onboarding the first startup is not blocked.
- **Ended assignment 30-day note grace window**: `mentor_assignments.ended_at` is stamped automatically when status becomes `'ended'`. `session_notes` allows the mentor who authored the note to read it for 30 days after `ended_at`, while `startups`, `startup_finances`, and `sessions` are blocked immediately.
- **Offline conflict storage**: Added `session_note_conflicts` so `session_notes.session_id` remains `UNIQUE` while preserving competing edits until resolved.
- **TypeScript pinned to `5.9.3` and ESLint pinned to `9.39.5`**: `eslint-config-next@16.5.3` declares `typescript >=4.8.4 <6.1.0`, and `eslint-plugin-react` supports ESLint up to `9.x`. Pinning avoids peer conflicts until upstream adds TS 7 / ESLint 10 support.
- **Local PostgreSQL 17 on Windows without WSL2**: This machine does not have WSL2 installed, so Docker Desktop's Linux engine cannot start. Gate 1 database checks run against official EnterpriseDB PostgreSQL 17.12 binaries in `%USERPROFILE%\.local\postgres17`. `docker-compose.yml` stays ready for Linux/macOS/WSL2 environments.

## Package justifications

- `next@16.5.3`: App Router SSR framework per section 12.
- `react@19.3.1`, `react-dom@19.3.1`: Runtime peer dependencies for Next.js 16.
- `pg@8.23.1`: Standard PostgreSQL client for RLS-scoped transactions and migrations.
- `zod@4.6.7`: Shared edge schema validation for forms and API routes.
- `nodemailer@11.1.0`: SMTP transport for Mailpit or AIC's production relay.
- `qrcode@1.5.4`: Offline server-side QR code PNG generation for TOTP enrollment.
- `@fontsource/bricolage-grotesque@5.3.2`, `@fontsource/figtree@5.3.1`, `@fontsource/noto-sans-devanagari@5.3.2`, `@fontsource/noto-sans-bengali@5.3.1`: Self-hosted typography with unicode-range splitting and zero external CDN requests.
- `typescript@5.9.3`: Strict type checking compatible with `eslint-config-next@16.5.3`.
- `eslint@9.39.5`, `eslint-config-next@16.5.3`: Flat-config static analysis including React, hooks, and Next rules.
- `vitest@5.1.2`: Fast unit and database integration test runner.
- `tsx@4.23.16`: Runs TypeScript migration, seed, and RLS policy-guard scripts directly.
- `@types/node@24.19.5`, `@types/pg@8.23.1`, `@types/nodemailer@8.0.2`, `@types/qrcode@1.5.6`, `@types/react@19.3.4`, `@types/react-dom@19.3.0`: Strict TypeScript type definitions matching runtime versions.
