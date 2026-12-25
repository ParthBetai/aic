import type { ClientBase } from "pg";
import { MEASURES } from "@/features/reports/counts";
import { ERASED_NAME } from "@/features/people/repo";

/** Sign-in codes and attempt counts are useless after a day, whatever the periods say. */
const SHORT_LIVED = "INTERVAL '1 day'";

/** Each statement removes one kind of thing older than $1 days, and gives back how many. A missing period keeps everything. */
const STEPS: ReadonlyArray<{ rule: string; name: string; sql: string }> = [
  {
    rule: "cohort_records",
    name: "startups",
    sql: `WITH due AS (
            SELECT id FROM cohorts WHERE ends_on + $1::int < (now() AT TIME ZONE 'Asia/Kolkata')::date
          ), counts AS (
            UPDATE cohorts c SET kept_counts = jsonb_build_object(
              'startups', (SELECT count(*) FROM startups s WHERE s.cohort_id = c.id),
              'planned', (SELECT count(*) FROM session_facts f WHERE f.cohort_id = c.id AND ${MEASURES.planned}),
              'held', (SELECT count(*) FROM session_facts f WHERE f.cohort_id = c.id AND ${MEASURES.held}),
              'missed', (SELECT count(*) FROM session_facts f WHERE f.cohort_id = c.id AND ${MEASURES.missed}))
            WHERE c.id IN (SELECT id FROM due) AND c.kept_counts IS NULL
              AND EXISTS (SELECT 1 FROM startups s WHERE s.cohort_id = c.id)
          )
          DELETE FROM startups WHERE cohort_id IN (SELECT id FROM due)`,
  },
  {
    rule: "cohort_records",
    name: "report_notes",
    sql: `DELETE FROM report_notes WHERE (month + INTERVAL '1 month')::date + $1::int < (now() AT TIME ZONE 'Asia/Kolkata')::date`,
  },
  {
    // An account is created only when an invitation is accepted, so one never activated is an unused invitation.
    rule: "unactivated_accounts",
    name: "invitations",
    sql: `DELETE FROM invitations WHERE accepted_at IS NULL AND created_at + make_interval(days => $1::int) < now()`,
  },
  {
    rule: "closed_accounts",
    name: "accounts",
    sql: `WITH due AS (
            SELECT p.id, ce.email_normalized FROM profiles p LEFT JOIN contact_emails ce ON ce.person_id = p.id
            WHERE p.status = 'closed' AND p.full_name <> '${ERASED_NAME}'
              AND p.closed_at + make_interval(days => $1::int) < now()
          ), i AS (DELETE FROM invitations WHERE email_normalized IN (SELECT email_normalized FROM due)),
          e AS (DELETE FROM contact_emails WHERE person_id IN (SELECT id FROM due)),
          t AS (DELETE FROM contact_phones WHERE person_id IN (SELECT id FROM due)),
          -- People write a new address or number here, because this is how they ask for a change.
          d AS (UPDATE data_requests SET detail = '${ERASED_NAME}', answer = '' WHERE person_id IN (SELECT id FROM due))
          UPDATE profiles SET full_name = '${ERASED_NAME}' WHERE id IN (SELECT id FROM due)`,
  },
  ...["consents", "data_requests"].map((table) => ({
    rule: "consent_records",
    name: table,
    sql: `DELETE FROM ${table} t USING profiles p
          WHERE p.id = t.person_id AND p.status = 'closed' AND p.closed_at + make_interval(days => $1::int) < now()`,
  })),
  {
    rule: "audit_log",
    name: "audit_log",
    sql: `DELETE FROM audit_log WHERE occurred_at + make_interval(days => $1::int) < now()`,
  },
  {
    rule: "audit_log",
    name: "sign_ins",
    sql: `DELETE FROM auth_sessions WHERE LEAST(revoked_at, expires_at) + make_interval(days => $1::int) < now()`,
  },
];

export type RetentionCounts = Record<string, number>;

/**
 * Removes what has been kept long enough. Unless `remove` is true it does the same work and then takes it all back,
 * so a dry run counts exactly what a real run would remove.
 */
export async function applyRetention(client: ClientBase, { remove }: { remove: boolean }): Promise<RetentionCounts> {
  const removed: RetentionCounts = {};
  await client.query("BEGIN");
  try {
    // One run at a time. A second one waits, then finds nothing left.
    await client.query("LOCK TABLE retention_runs IN SHARE ROW EXCLUSIVE MODE");
    const { rows } = await client.query<{ rule: string; days: number }>(
      "SELECT record_type AS rule, keep_days AS days FROM retention_rules"
    );
    for (const step of STEPS) {
      const days = rows.find((row) => row.rule === step.rule)?.days;
      if (days !== undefined) removed[step.name] = (await client.query(step.sql, [days])).rowCount ?? 0;
    }
    removed.sign_in_codes =
      (await client.query(`DELETE FROM auth_otp_codes WHERE expires_at + ${SHORT_LIVED} < now()`)).rowCount ?? 0;
    await client.query(`DELETE FROM auth_rate_limits WHERE window_started_at + ${SHORT_LIVED} < now()`);
    if (!remove) await client.query("ROLLBACK");
    await client.query(`INSERT INTO retention_runs (job_name, dry_run, removed_counts) VALUES ('retention', $1, $2)`, [
      !remove,
      JSON.stringify(removed),
    ]);
    if (remove) await client.query("COMMIT");
    return removed;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  }
}
