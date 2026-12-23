# Decisions

## Architecture and stack

- **Pure PostgreSQL (`pg`) with RLS context instead of Supabase JS SDK**: Works identically on local PostgreSQL 17 and Supabase Mumbai when provisioned, avoids vendor lock-in, and guarantees Row Level Security cannot be bypassed by browser credentials.
- **Separate `aic_auth` role for pre-auth and auth flows (no `DATABASE_ADMIN_URL` at runtime)**: Sign in, joining, second step (TOTP), session lookup, and rate limits run under `aic_auth` (`NOBYPASSRLS`, no access to startups/finances/notes/audit reads). All domain queries run under `aic_app` (`NOBYPASSRLS`). Only CLI migration/seed/guard scripts touch `DATABASE_ADMIN_URL`.
- **Role read from database inside `app_role()`**: Queries `public.profiles` for `status = 'active'` inside Postgres rather than trusting a cookie/JWT role claim.
- **PII split tables**: Email (`contact_emails`), phone (`contact_phones`), and financials (`startup_finances`) live in dedicated tables enforced by RLS. Emails are readable only by admins and the person themselves.
- **Plain CSS custom properties + CSS Modules**: Exact 11-token flat palette from Section 8 with minimal client JS.
- **Custom RFC 6238 TOTP in Node `crypto` + replay prevention**: Verified against all six published RFC 6238 Appendix B SHA-1 test vectors. `auth_mfa.last_used_totp_step` rejects replayed codes in the same or earlier 30-second window. Secrets encrypted with AES-256-GCM; recovery codes HMAC-SHA256 hashed and single-use. Admin MFA reset deletes `auth_mfa`, revokes active sessions, and writes an `mfa_reset` audit entry.
- **Hashed IP rate limiting with trusted-proxy guard**: Pre-auth endpoints (`request-otp`, `verify-otp`, `mfa/verify`, `accept-invite`, `/join`) limit by HMAC-SHA256 hashed IP bucket (`auth_rate_limits`), ignoring `X-Forwarded-For` / `X-Real-IP` unless `TRUST_PROXY=true` and the proxy proves itself with `TRUSTED_PROXY_SECRET` (the app refuses to start with one and not the other). Without a proxy every visitor shares one bucket, so production must run behind one. Raw IP addresses are never stored.
- **Automatic content-free audit triggers**: `audit_record_change()` logs `actor_id`, `action`, `record_type`, `record_id`, and `occurred_at` on `profiles`, `startups`, `startup_finances`, `mentor_assignments`, `sessions`, `session_notes`, `next_actions`, `specialist_requests`, `data_requests`, and `consents` — never old/new field values.
- **Local QR data URL (`qrcode.toDataURL`)**: Generates TOTP enrollment QR codes offline on the server so `otpauth://` secrets never leave the server to third-party services.
- **Part B settled decisions**:
  - Second step: authenticator app TOTP + recovery codes (no SMS).
  - Emails: admin and self only.
  - Ended assignment notes: note text and date only for 30 days (no startup name or link).
  - Invited specialist before accepting: need, stage, and vertical only (full startup record unlocks upon accept; never revenue/funding).
  - Anchor mentor with 1 startup: warn ("1 of 2 to 3"), do not block, do not ask for override reason; written reason required outside 6–8 months; 4th startup always refused.
  - Retention overlap: periods kept editable and flagged for AIC's legal adviser; no real-data deletion before sign-off.
- **Offline conflict storage**: `session_note_conflicts` keeps competing offline note edits while keeping `session_notes.session_id` unique.
- **TypeScript pinned to `5.9.3` and ESLint pinned to `9.39.5`**: Accepted peer compatibility with `eslint-config-next@16.5.3` and `eslint-plugin-react`.
- **Local PostgreSQL 17 on Windows without WSL2**: Runs official EnterpriseDB PostgreSQL 17.12 binaries in `%USERPROFILE%\.local\postgres17`. `docker-compose.yml` stays ready for Docker hosts.

## Package justifications

- `next@16.5.3`: App Router SSR framework per section 12.
- `react@19.3.1`, `react-dom@19.3.1`: Runtime peer dependencies for Next.js 16.
- `pg@8.23.1`: Standard PostgreSQL client for RLS-scoped transactions and migrations.
- `zod@4.6.7`: Shared edge schema validation for forms and API routes.
- `nodemailer@11.1.0`: SMTP transport for Mailpit or AIC's production relay.
- `qrcode@1.5.4`: Offline server-side QR code PNG generation for TOTP enrollment.
- `@fontsource/bricolage-grotesque@5.3.2`, `@fontsource/figtree@5.3.1`, `@fontsource/noto-sans-devanagari@5.3.2`, `@fontsource/noto-sans-bengali@5.3.1`: Self-hosted typography with zero external CDN requests.
- `typescript@5.9.3`: Strict type checking compatible with `eslint-config-next@16.5.3`.
- `eslint@9.39.5`, `eslint-config-next@16.5.3`: Flat-config static analysis including React, hooks, and Next rules.
- `vitest@5.1.2`: Unit and database integration test runner.
- `tsx@4.23.16`: Runs TypeScript migration, seed, and RLS policy-guard scripts directly.
- `@playwright/test@1.66.1`: Automated browser E2E testing at 360px/1440px, keyboard navigation, and screenshots.
- `@axe-core/playwright@4.14.1`: Automated WCAG 2.2 AA accessibility auditing in browser tests.
- `@types/node@24.19.5`, `@types/pg@8.23.1`, `@types/nodemailer@8.0.2`, `@types/qrcode@1.5.6`, `@types/react@19.3.4`, `@types/react-dom@19.3.0`: Strict TypeScript type definitions.
