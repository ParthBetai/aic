# Security review against OWASP ASVS 5.0, level 2

Done on 2026-12-24 by the people who built the product, by reading the code and running the tests. It is not an independent review or a penetration test. AIC should arrange one before launch. Requirements are summarised by chapter, not quoted one by one.

| Chapter | Result | Evidence, or what is missing |
| --- | --- | --- |
| V1 Encoding and sanitising | Met | Every query uses parameters. The parts of a query chosen by a filter come from a fixed list. Notes are plain text and React escapes them. No raw HTML is ever inserted |
| V2 Validation and business rules | Met | One schema for each form, checked on the server. Limits on mentors, sessions and notes are enforced again by the database |
| V3 Browser protection | Met, one exception | Content security policy with a new nonce for each request, no framing, `nosniff`, HSTS. The sign-in cookie is `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`. Others remember the language, the colours and which pages someone has been shown around. They open nothing, and hold no name and no address. Changes from another site, or without an origin, are refused. Exception: inline styles are allowed |
| V4 Web service | Met, one part at the proxy | Changes are POST with JSON only. The size of a request must also be limited at the proxy |
| V5 Files | Mostly not used | Nothing can be uploaded except a short recording. It is limited in size and type and never stored |
| V6 Signing in | Partly met | One-time codes last 10 minutes, work once and allow five tries. In 15 minutes one email can ask for five codes and try ten from one address, 30 of each in all, and one address can make 100 tries. A new code replaces the older one. The page answers before the email goes out, so neither the wait nor a fault shows who has an account; a fault is only in the server log. Admins and portfolio managers need a second step. **Mentors and founders have only the email code**, as AIC decided. Level 2 expects a second step for everyone |
| V7 Sessions | Met | Sessions end after 12 hours without use, after seven days in any case, on a role change, and when an account closes. People can see and end theirs. Passing the second step replaces the session key |
| V8 Access | Met | Row level security on all 31 tables, forced even for the owner of the tables. 620 checks of every table, role and action. Nine people each try to read, add, change and delete every record of startups that are not theirs. Direct requests from each role are tested in the browser |
| V9 and V10 Tokens and single sign-on | Not used | |
| V11 Cryptography | Met | Codes, session tokens and invitations are stored only as hashes. Authenticator keys are encrypted with AES-256-GCM. No key is in the code |
| V12 Secure connections | At installation | HTTPS and an encrypted database connection depend on the hosting. Email goes to another computer only over an encrypted connection |
| V13 Settings | Met | At a public address the app refuses to start without HTTPS, with the example secrets or database passwords, without a mail server or the proxy settings, or with the test mail server or the speech stand-in. Test pages are blocked in production. The app does not need the owner account of the database |
| V14 Personal data | Partly met | No personal data in addresses, logs or email subjects, and a test searches for it. Answers are not stored by browsers or proxies. Notes not yet sent stay on the mentor's own device, unencrypted, until they are sent or the mentor signs out |
| V15 Code and packages | Met | `npm audit` finds nothing. Secrets and packages are checked on every change. The history of the repository holds no secrets |
| V16 Records and errors | Partly met | Sign-ins, exports and changes are recorded without their content, and nobody can edit the record. Error pages give nothing away. When a mail server or the database refuses something, only the code of the fault is logged, because its message can hold an address. **The record is not copied to a separate system**, and nobody is alerted |
| V17 Video and audio calls | Not used | |

## Before launch

The demo on Vercel is not covered by this review. Anyone with its address can sign in as any invented person. Never put real details in it.

1. Host in India with encrypted storage and `sslmode=verify-full` on every database connection.
2. Set HTTPS at the proxy, limit request bodies to 6 MB, and set `TRUST_PROXY` and `TRUSTED_PROXY_SECRET`.
3. Create new values for `AUTH_SECRET` and `MFA_ENCRYPTION_KEY`, and new passwords for the three database roles. The owner account must be a superuser or have `BYPASSRLS`. Run `npm run db:check-rls` on the real service.
4. Turn on daily backups and run the restore proof below against the real service.
5. Send the server log somewhere the app cannot change, and alert on repeated failures to sign in.
6. Have at least two admins. Only another admin can reset a lost second step.
7. Arrange an independent penetration test.

## Backup and restore

`npm run db:prove-restore` takes a backup, restores it into a new database, and compares every table, access policy, trigger, function, view and permission. It then removes the copy and the file. It needs `pg_dump` and `pg_restore` on the PATH.

Result on the test data, 2026-12-25: 31 tables, 148 policies, 64 triggers, 49 functions, 1 view and every permission identical. Backup in 0.9 seconds, restore in 2.3 seconds, while other work was running. This was on one local server. The three database roles belong to the server, not to the backup, so a restore onto a new server must create them first with `npm run db:migrate` on an empty database there. Settings made with `ALTER DATABASE` are not in a backup either, and the app needs none. The hosted service has not been tested.

## Speed

`tests/e2e/after.spec.ts` opens eleven pages on an emulated phone, four times slower than this computer, on 4G at 9 Mbit/s with 165 ms delay. The server ran on the same computer. The results are in [speed.txt](screenshots/gate3/speed.txt). On mentor home nothing answers on the page itself, only links, so its answer time reads 0. A real phone and the real hosting have not been measured.

Every page is also checked to load less than 150 KB of compressed scripts.
