# Personal data breach response note (draft)

Status: Draft pending legal review by AIC's adviser before launch. Replace every bracketed placeholder.

## Response lead and contacts

- Organisation: `[AIC organisation name]`
- Incident lead: `[AIC incident lead name and phone]`
- Grievance Officer / DPO contact: `[AIC Grievance Officer name and email]`
- Technical contact: `[AIC technical contact email]`
- Data Protection Board reporting channel: `[Data Protection Board of India reporting link]`

## Immediate steps (first 4 hours)

1. Contain the issue: revoke affected sessions, rotate `AUTH_SECRET`, `MFA_ENCRYPTION_KEY`, and database credentials if suspected exposed.
2. Preserve evidence: export relevant `audit_log` rows and server logs (without personal data in URLs or plain-text notes) into restricted read-only storage.
3. Determine scope: which record types, tables, cohorts, and count of affected individuals are involved.

## Notification duties (DPDP Act and Rules)

1. Notify affected individuals without undue delay via `[AIC sender email]` with plain facts: what happened, what data was involved, what was done to contain it, and whom to contact.
2. Submit the initial notice to the Data Protection Board of India immediately on confirming a personal data breach, and submit the detailed report within **72 hours** (or any stricter timeframe confirmed by AIC's legal adviser).
3. Record timeline, decisions, and corrective actions internally; keep legal adviser involved before external statements.

## Post-incident review (within 14 days)

- Add a regression test covering the root cause.
- Confirm backups and restore integrity before resuming normal operations.
