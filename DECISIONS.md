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

## Mentoring (steps 6 to 10)

- **An assignment ends when its last day ends in India**, whether or not anyone pressed End. Access, the three-startup limit and the choice of mentors all use `assignment_is_live()`. An assignment that starts later already gives access, so a mentor can prepare.
- **History is written by the database**: `session_changes` and `startup_stage_history` rows come from triggers, and a move without a reason is refused.
- **Clashes say who is busy, never with whom**: `session_clashes()` can look across startups a portfolio manager cannot see, and returns only "mentor" or "startup".
- **One definition of every number**: the view `session_facts` and the `MEASURES` table in `src/features/reports/counts.ts`. The dashboard, its lists and the startups list all read them. Splits use a startup's stage today, not its stage on the day of the session.
- **Notes overdue** counts held sessions only. A past session with no answer counts as "needs an update".
- **Open pages check their access every 5 seconds** and when a tab comes back to the front (`/api/pulse`). The check does not count as use, so it never delays the 12-hour sign out. The server itself refuses from the moment an assignment ends.
- **Notes save as they are written.** A save that got no answer is sent again word for word, and the server treats a repeat as already done. If the shared notes changed in between, both versions are kept in `session_note_conflicts` and the person chooses.
- **Offline works on a page that is already open.** There is no service worker, so a page cannot be opened for the first time offline. Notes that were not sent stay on the device, and every page shows a link to them until they are sent or the person signs out.
- **Startup filters are kept on the device**, not in the address, because a search can be a name.
- **Wrap-up step 3 suggests the last sentence of the notes as the next action.** The mentor sees it and can change it.
- **Only a held session needs notes and a next action.** "They didn't come" and "We moved it" finish straight away.
- **A startup may have more than one anchor mentor.** The brief limits startups per mentor, not mentors per startup.

## Today, Home and reminders (step 11)

- **A session needs a wrap-up from its end until the mentor has answered and, if they met, the notes and next actions are in.** The view `session_facts` says so (`needs_wrap_up`, `wrap_up_late`), and the pages and the reminder job both read it. A session the mentor never answered about is chased like one with missing notes.
- **A suggested new time stops the reminders.** It waits for AIC, and shows on Today.
- **A reminder is written down before it is sent.** The unique key on `reminders` makes a second copy impossible. If the mail server was certainly never reached, the row is removed and the next run tries again. If it is unclear, no second copy is sent: a missed reminder is better than two, and the item stays on Today.
- **The job runs every hour with the owner connection** (`npm run job reminders`), never inside the app. An admin's email goes out once a day, from nine in the morning in India, with a count and one link. AIC's host needs to start the job; nothing on the local machine does.
- **"Send a reminder" is one email per session per day**, however many people press it. The item then rests for two days in its own list, and comes back if nothing happened.
- **A quiet startup appears on Today after 30 days without a held session**, only while it has a mentor and nothing planned. The table still shows how long it has been.
- **Dates follow the language of the page.** Hindi names the part of the day instead of am and pm.

## Asking a specialist (step 12)

- **A specialist helps for 31 days, counted from the day they accept** (`specialistDays` in `src/config/app.ts`). The brief gives no length, so this is the shortest one that fits "one need". An admin can end it sooner. AIC should confirm it.
- **Suggestions follow a fixed order and the first difference decides**: matching expertise, vertical, free time, fewest startups now, most past help. The page shows the reason, never a rank or a number. Words are compared, so a need written in Hindi matches only expertise written in Hindi; the vertical still counts.
- **Proposing someone else closes the open invitation at once.** The database refuses a late "yes". When the new mentor is asked, the old unanswered invitation row is removed and the audit log keeps that it existed.
- **Two days without an answer returns the request to the portfolio manager's Today**, worked out from the time of the invitation, so no job has to run for it. An admin sees it only when the startup has no portfolio manager.
- **Workload is shown to staff as two counts** for the whole of AIC, with no startup named (`mentor_workload()`).
- **Founders hear a mentor's name only after that mentor accepts.**
- **A connection is never taken while another is held.** The check that open pages make every five seconds did this, and about ten at the same moment stopped the app. It now uses one, a full pool gives an error after ten seconds instead of waiting for ever, and a test sends sixty checks at once.

## Speaking in notes (step 13)

- **Speech is off unless `SPEECH_SERVICE` is set.** The only setting besides `off` is `test`, which gives the same sample words and sends nothing anywhere. AIC's provider goes behind `SpeechService` in `src/features/speech/service.ts`. With speech off there is no Speak button at all.
- **Saying yes does not start the microphone.** The question is asked alone, the first time someone presses Speak, and both answers look the same. The server checks the newest answer on every recording, so a no works at once on pages already open.
- **A recording lasts two minutes at most** and lives only in the page and in one request. It is never written to disk, the database or a log. Sixty recordings an hour are allowed for each person.
- **`experimental.useOffline` is on in `next.config.ts`.** Without it, a background refresh caught by a dropped connection replaces the page someone is writing on with the browser's offline page. The notes were safe on the device, but the page was gone. A test drops the connection at that moment.
- **An owner and due date are filled in from the last sentence only**, and nothing is sent until the mentor finishes. A name is matched as it is spelled in the profile, so a Hindi or Bengali sentence fills in the date but usually not the person.

## Monthly report (step 14)

- **The report is the dashboard page, laid out for paper.** "Print or save as PDF" opens the browser's own print window. The figures cannot differ from the dashboard because they are the same ones, Hindi is set correctly, and no PDF package is needed. The cost is one more tap, in the print window.
- **An admin's note covers all of AIC and any admin can change it.** A portfolio manager's note covers their own startups. Admins read every note, and managers read only their own.
- **Taking a copy is logged and limited to 20 an hour for each person.** Printing from the browser's own menu cannot be logged, as with any page.

## My data, data requests and clean-up (step 15)

- An admin closes the account to complete a request to delete. That one act hides the person, ends their sign-ins and running assignments, marks the request done and emails them what is kept and until when. Refusing needs a written reason.
- A closed account is hidden by one access rule on `profiles`, so every page falls back to "A former mentor" instead of a name. Closing is final. The database refuses to remove the last admin, even when two admins try at once.
- Sessions already planned with a person who leaves are not cancelled by the app. The admin is told how many there are first. Cancelling them would write a reason nobody gave.
- Email is the sign-in address, so a person asks for it to be changed and an admin changes it. Name and phone they change themselves.
- The clean-up only counts unless it is started with `--delete`. A dry run does the real work inside a transaction and takes it back, so its counts cannot differ from a real run. No real deletion may be scheduled until AIC's adviser has confirmed the periods.
- "Accounts never activated" are unused invitations, because an account exists only once an invitation is accepted.
- Erasing a closed account replaces the name with a dash and deletes the email, phone and invitations. The row stays so that records others still need keep their shape.
- Counts of startups and of planned, held and missed sessions are stored on the cohort when its records go. No new table.
- The first admin of a real installation is invited by `npm run db:first-admin`. It refuses once an active admin exists.
- Notices can only be added. A new version does not ask people to agree again: whether they must is a legal question for AIC.

## Hindi throughout (step 16)

- The server checks every form and answers in the page's language. The browser's own messages are turned off because they follow the browser's language, not the page's.
- An invitation email is in both languages, because nobody knows yet which one the person reads.
- Device names are product names only, such as "Chrome, Android". An unknown browser is named in the reader's language.
- Every Hindi page is searched for English words in the browser tests. Names and what people typed are left out. The date and time pickers are drawn by the browser and may still use its language.
- No Hindi text has been read by a fluent speaker. `npm run hindi:list` writes all of them to `docs/hindi-review.csv`.

## Speed, access and security checks (step 17)

- Every page has its own title. It may name a startup or a session, but never a person, because titles stay in the browser's history.
- A refused form links its message to the field that caused it, so a screen reader reads both.
- A form can be sent only once its page is ready. Before that the browser would send it itself and empty it.
- A sign-in ends after 12 hours without use, as the brief asks, and after seven days in any case. The server counts both. The cookie itself lasts seven days: a 12-hour one signed people out in the middle of a working day.
- Signing out is a full page load, so nothing the person had open stays in that tab.
- Speed is measured in the browser tests on an emulated phone, after the other tests have finished. The limits fail the test.
- Fonts are loaded early and never swapped in late. If one misses the first paint, that visit uses the device's own font, because a page that moves is worse than a plainer one. GitHub's Linux machine found this: Windows has a font of nearly the same width, which hid it.
- The browser tests use three browsers at once. Six ran an 8 GB computer out of memory and the longest tests timed out.
- `npm run db:prove-restore` compares contents, access policies, triggers, functions and permissions, not only row counts.

## What the pages were missing (24 December 2026)

A check of every line of the brief's access table against the pages found rights the database gave and no page offered.

- An admin fills in a mentor's profile and free times with the mentor's own forms. The request then names the mentor, and row level security refuses anyone else who does the same.
- An admin changes the dates of a running assignment. The rules of length and of three startups apply again, and sessions left after the new last day are pointed out first.
- Mentors and staff correct a next action's words, owner and date. There is no delete: an action nobody needs is marked done.
- Phone numbers show on the startup's page, to staff only. Before this, agreeing to reminders by phone changed nothing.
- Founders are invited from their startup, so nobody joins with nothing to see. Someone who already has an account is added from their own page instead.
- Only the newest invitation to an address works, and an admin can withdraw it. Nobody can be invited before a privacy notice is published. The very first admin is the exception, because only an admin can publish one.
- The language switch also changes the language of a signed-in person's emails.
- Signing out asks once when notes on the device were never sent.
- A server at a public address stops at start-up when a setting is missing or unsafe, and names the setting. The security review said this before it was true.
- Today's date always means India's date and never comes from the time zone of the database. The database tests also pass with every connection twelve hours behind UTC.

## What independent reviews found (25 December 2026)

Five reviews each compared one part of the brief with the code and proved on the test database what they found. They were cut short, so screens, accounts and texts were then reviewed again to the end, and each finding was checked by someone who tried to disprove it. What held up is fixed. Access and business rules were reviewed to the end last. Nobody could reach a startup that was not theirs. What was missing were fields, and a few cases in daily use.

- An assignment's last day counts, so six months from 1 January end on 30 June. Before this, those dates asked for a written reason.
- "How it is going" on Today speaks of the anchor mentor only, because the target of two sessions a month is theirs. The number beside it counts every session.
- Reminders start again when a session is moved to a new time.
- A request for help says when the mentor accepted, and when that work is over. If the mentor leaves before answering, the request is open again.
- Open actions follow a mentor and a startup into a new assignment. Someone who has left cannot be given one.
- Each person changes only their own optional uses, in the database too. The access test had expected otherwise, against section 4 of the brief.
- "Phone reminders" means that the portfolio manager sees the number and reminds the person. The app sends nothing to a phone, and the text now says so.
- After signing in, a person lands on the page their email named, and only ever on a page of this app.
- Recent changes shows the same change by one person to one record on one day as one line. The log itself keeps every entry.
- Words nobody touched follow a colleague's change. Only two people who both typed are asked to choose between versions.
- The wrap-up shows one action and lists the others from the session page. It never drops one.
- Notes that can no longer be sent, because the session was cancelled or is no longer theirs, can be read and removed from the line at the top of any page.
- One email may ask for five codes in 15 minutes from one address and 30 in all. One address may make 100 tries, because a whole cohort can share AIC's connection.
- The sign-in page answers before the email goes out, so that neither the wait nor a fault shows who has an account. The cost: someone whose email failed is not told, and asks for a new code.
- A second startup with the same name in the same cohort is refused, because it is nearly always the same one sent twice.
- When a closed account is erased, the text of its data requests goes too, because people write new addresses and numbers there.
- The database holds the fields as well as the records. History comes from triggers alone, nobody can sign with another person's name, a decided request stays decided, and an ended sign-in stays ended. Profiles are never deleted, because the log would lose who did what.
- A mentor who is assigned to the same startup again gets their own earlier sessions there back, and may change their notes.
- The form for a startup's details sends only what was changed in it, so a form left open does not put back an old stage.
- An answer that arrives a second time, after the portfolio manager has corrected it, changes nothing.
- A declined request stays in the portfolio manager's list for 30 days, with the admin's reason. A specialist sees the need they agreed to help with, and mentors and founders see until when they work together.
- A copy of a former mentor's own data holds the notes they may still read, and names no startup. The copy an admin sends holds everything.

## Demo (28 December 2026)

- A demo is fixed when the app is built, never by a setting on a server, so a real installation cannot be turned into one.
- It shows sign-in codes on the page and asks for no second step, because many people share the invented accounts. A code is shown only for an address ending in `.invalid`, which can belong to nobody.
- The app still connects with its two limited accounts, so the access rules in a demo are the real ones.

## AIC look (29 to 31 December 2026)

- The user sent a picture of a CRM (StratusCRM) and AIC's logo, and asked for that layout in AIC's colours. The first version copied it with muddy colours, boxes in boxes and ten icons without a name, and they called it sloppy. They asked for the simplest version: one that someone old and new to computers can use the first time, with a walkthrough of every part.
- The next two versions answered with straight white boxes, first many and then fewer. The user found them crowded, then "not aesthetic" and "too much block block everywhere". So on 30 December three looks without any box were drawn on copies of the real pages, and the user chose one from pictures: **Red horizon**. In matters of taste, pictures of real pages and a choice of three work better than another guess.
- **The top of every page is one red field**, from `#941b23` to `#b8242d`, closed by one wide curve. It holds the menu, the title in light white letters, one sentence that says what matters now, and one row of actions. The rings of the "c" in AIC's logo stand behind it as drawn lines. It is one component, `PageTop`, drawn on the server, so it costs no script.
- **Under it the page is open and white.** No box, no outline, no filled strip, no line between rows, only one thin line under the heads of a table. Space parts things: 96 pixels between parts, 40 under a heading, 32 between rows. Everything begins at one of three left edges: 0, 360 or 710 of a width of 1240.
- Circles stand for people (rose) and startups (sand). Curved lines are used only where they say something: who helps a startup and what comes next (red when it is late), the days of the next sessions, and what happened to a startup.
- **A filled button saves, sends or is the most urgent thing. A pale one does something smaller. An underlined word leads somewhere.** All are at least 44 pixels high. One thing has one name: the action at the top, the button and the page all say "Schedule a session".
- Names that open a record are black with a thin line under them. Red letters are kept for what can be done and for what is late. Every icon has its word beside it. Text is 16 pixels or larger.
- There is no side bar. The few things wanted from anywhere are circles with their word in the red field, on the pages of the menu but not on the page of one record, which has a way back instead. On a phone the Menu button holds the pages, these actions and the walkthrough. A founder has five words, which fit, so they stay in sight.
- A list has three or four columns. What belongs to a name stands under it in grey. With six columns the words broke, and on a tablet the last one was cut off.
- A part whose name would repeat the name of the page does not show it (`hideTitle`). A screen reader and the walkthrough still have it.
- The sentence that explains a part is heard in the walkthrough. It stands on the page only before someone has an account, and where it says something they need while they act (`showAbout`). `Panel` does not compile without it, so no part can be added that nobody explains.
- The colours are on the account page, and printing is at the foot of a page. Forms and steps have no print link.
- **The walkthrough** (`src/components/app/Guide.tsx`) opens by itself the first time someone opens a page, and shows its parts one by one. It takes the names of the parts from the page itself, so the two cannot differ. The first one also explains every word of the menu and the actions at the top. The part that is explained stands at the top of the window and the words below it, so the one never covers the other. "Stop the tour" ends it for every page, and "Show me around" starts it again. The cookie `aic_guide_…` holds the pages one person has been shown, or `off`. It has one name for each person, so that the second to use a computer is shown around too.
- The menu keeps AIC's own pages. The picture's Leads, Opportunities and Quotes have no records here, so they have no menu items.
- **One thing, one name.** The job after a session is called "Write the notes" everywhere on the screen, never a wrap-up. The code, and this file, keep the word wrap-up for the three steps. A session is called a session, and the walkthrough says once that it is a meeting. A vertical is a "field". Cohort, anchor mentor and specialist are AIC's own words, so they stay and are explained where they stand.
- An action finished under "Unfinished from last time" stays in the list, crossed out, for twelve hours. Before, the row vanished under the hand that pressed the button.
- People are shown by their initials. The app holds no photos, and faces of strangers beside real names would be wrong.
- **The Progress page stores nothing new.** Startups, mentors, sessions and next actions are read as they are, so there is no new table and no new access rule. A button in a row does exactly what it does elsewhere, through the same routes. `src/features/journeys/board.ts` holds the rules.
- A founder's board says that AIC is looking for a mentor. It never holds the name of one who has not said yes, not even in data the page does not show.
- The frame (the menu) is in `src/app/(app)/layout.tsx` and stays while pages change. It decides nothing about access: every page still checks for itself.
- The red number beside "Waiting for you" counts the same list as the Today page, so the two cannot disagree.
- The logo in `src/components/ui/Logo.tsx` was drawn again from a picture 101 pixels wide. Replace it once AIC sends the original file.
- Icons are drawn once in each page (`IconSet`) and not in the scripts, layout styles that only the server uses are global, and the walkthrough is fetched only when it opens. This keeps every page under 150 KB of script.
- The pictures in `docs/screenshots/gate1` to `gate3` show earlier looks. `docs/screenshots/look` shows this one.

## Package justifications

- `next@16.5.3`: App Router SSR framework per section 12.
- `react@19.3.1`, `react-dom@19.3.1`: Runtime peer dependencies for Next.js 16.
- `pg@8.23.1`: Standard PostgreSQL client for RLS-scoped transactions and migrations.
- `zod@4.6.7`: Shared edge schema validation for forms and API routes.
- `nodemailer@11.1.0`: SMTP transport for Mailpit or AIC's production relay.
- `qrcode@1.5.4`: Offline server-side QR code PNG generation for TOTP enrollment.
- `@fontsource-variable/outfit@6.0.0`: The round typeface closest to the picture, free to use (OFL). One file holds every weight.
- `@fontsource/inter@5.3.2`: The rupee sign, which Outfit does not have.
- `@fontsource/noto-sans-devanagari@5.3.2`, `@fontsource/noto-sans-bengali@5.3.1`: Hindi and Bengali. All fonts are served by the app itself.
- `typescript@5.9.3`: Strict type checking compatible with `eslint-config-next@16.5.3`.
- `eslint@9.39.5`, `eslint-config-next@16.5.3`: Flat-config static analysis including React, hooks, and Next rules.
- `vitest@5.1.2`: Unit and database integration test runner.
- `tsx@4.23.16`: Runs TypeScript migration, seed, and RLS policy-guard scripts directly.
- `@playwright/test@1.66.1`: Automated browser E2E testing at 360px/1440px, keyboard navigation, and screenshots.
- `@axe-core/playwright@4.14.1`: Automated WCAG 2.2 AA accessibility auditing in browser tests.
- `@types/node@24.19.5`, `@types/pg@8.23.1`, `@types/nodemailer@8.0.2`, `@types/qrcode@1.5.6`, `@types/react@19.3.4`, `@types/react-dom@19.3.0`: Strict TypeScript type definitions.
