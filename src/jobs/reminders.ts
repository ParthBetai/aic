import type { ClientBase } from "pg";
import { getDictionary, resolveLocale } from "@/i18n";
import { fill } from "@/i18n/fill";
import { neverLeft, sendEmail } from "@/lib/email";
import { getServerEnv } from "@/lib/env";
import { istClock, istDay } from "@/lib/format";

const SUMMARY_FROM = "09:00";
/** The first reminder and three more. */
const MENTOR_REMINDERS = 4;

interface DueRow {
  sessionId: string;
  personId: string;
  email: string;
  language: string;
  kind: string;
  isMentor: boolean;
}

// The mentor hears at 48 hours, then every three days. The portfolio manager and the admins hear once.
// Only reminders since the session ended count (since_end), so a session that was moved starts again.
const DUE = `
  WITH late AS (
    SELECT f.id, f.ends_at, st.portfolio_manager_id,
           CASE WHEN assignment_is_live(ma.status, ma.ends_on) THEN f.mentor_id END AS mentor_id
    FROM session_facts f
    JOIN startups st ON st.id = f.startup_id
    JOIN mentor_assignments ma ON ma.id = f.assignment_id
    WHERE f.wrap_up_late
  ), sent AS (
    SELECT r.session_id, r.recipient_id, count(*)::int AS n, max(r.sent_at) AS last_at,
           (count(*) FILTER (WHERE r.sent_at > late.ends_at))::int AS since_end
    FROM reminders r JOIN late ON late.id = r.session_id WHERE r.kind LIKE 'notes:%' GROUP BY 1, 2
  ), due AS (
    SELECT late.id AS session_id, p.id AS person_id, p.language, p.role, late.ends_at, COALESCE(sent.n, 0) + 1 AS n
    FROM late
    JOIN profiles p ON p.status = 'active'
      AND (p.id IN (late.mentor_id, late.portfolio_manager_id) OR p.role = 'admin')
    LEFT JOIN sent ON sent.session_id = late.id AND sent.recipient_id = p.id
    WHERE COALESCE(sent.since_end, 0) = 0
       OR (p.id = late.mentor_id AND sent.since_end < ${MENTOR_REMINDERS} AND sent.last_at + INTERVAL '3 days' <= now())
  )
  SELECT due.session_id AS "sessionId", due.person_id AS "personId", ce.email, due.language,
         'notes:' || due.n AS kind, due.role = 'mentor' AS "isMentor"
  FROM due JOIN contact_emails ce ON ce.person_id = due.person_id
  WHERE (due.role = 'admin') = $1
  ORDER BY due.ends_at, due.person_id`;

/** Writes the reminder down before sending it, so a run that stops halfway can never send one twice. */
async function claim(client: ClientBase, rows: ReadonlyArray<DueRow>): Promise<string[]> {
  const ids: string[] = [];
  for (const row of rows) {
    const result = await client.query<{ id: string }>(
      `INSERT INTO reminders (session_id, recipient_id, kind) VALUES ($1, $2, $3)
       ON CONFLICT (session_id, recipient_id, kind) DO NOTHING RETURNING id`,
      [row.sessionId, row.personId, row.kind]
    );
    if (result.rows[0]) ids.push(result.rows[0].id);
  }
  return ids;
}

async function sendClaimed(
  client: ClientBase,
  ids: string[],
  message: { to: string; subject: string; text: string }
): Promise<boolean> {
  try {
    await sendEmail(message);
    return true;
  } catch (err) {
    // Tried again next time only if it certainly never left. Otherwise silence is better than a second copy.
    if (neverLeft(err)) await client.query(`DELETE FROM reminders WHERE id = ANY($1)`, [ids]);
    return false;
  }
}

export interface ReminderRun {
  reminders: number;
  summaries: number;
  failed: number;
}

/** Run every hour as a background job with the owner connection. Running it twice sends nothing twice. */
export async function sendDueReminders(client: ClientBase, now = new Date()): Promise<ReminderRun> {
  const run: ReminderRun = { reminders: 0, summaries: 0, failed: 0 };
  const lock = await client.query<{ locked: boolean }>(`SELECT pg_try_advisory_lock(hashtext('job:reminders')) AS locked`);
  if (!lock.rows[0]?.locked) return run;
  const origin = getServerEnv().APP_ORIGIN;
  try {
    for (const row of (await client.query<DueRow>(DUE, [false])).rows) {
      const ids = await claim(client, [row]);
      if (ids.length === 0) continue;
      const text = getDictionary(resolveLocale(row.language)).emails;
      const sent = await sendClaimed(client, ids, {
        to: row.email,
        subject: text.noteDueSubject,
        text: `${row.isMentor ? text.noteDueBody : text.noteDueManagerBody}\n\n${origin}/sessions/${row.sessionId}`,
      });
      if (sent) run.reminders += 1;
      else run.failed += 1;
    }

    // Admins get one email a day at most, from nine in the morning in India.
    if (istClock(now) < SUMMARY_FROM) return run;
    const byAdmin = Map.groupBy((await client.query<DueRow>(DUE, [true])).rows, (row) => row.personId);
    for (const [adminId, rows] of byAdmin) {
      const today = await client.query(
        `SELECT 1 FROM reminders WHERE recipient_id = $1 AND kind LIKE 'notes:%'
           AND (sent_at AT TIME ZONE 'Asia/Kolkata')::date = $2 LIMIT 1`,
        [adminId, istDay(now)]
      );
      const [first] = rows;
      if (today.rowCount || !first) continue;
      const ids = await claim(client, rows);
      const text = getDictionary(resolveLocale(first.language)).emails;
      const sent = await sendClaimed(client, ids, {
        to: first.email,
        subject: text.summarySubject,
        text: `${fill(text.summaryBody, { n: ids.length })}\n\n${origin}/today`,
      });
      if (sent) run.summaries += 1;
      else run.failed += 1;
    }
    return run;
  } finally {
    await client.query(`SELECT pg_advisory_unlock(hashtext('job:reminders'))`);
  }
}
