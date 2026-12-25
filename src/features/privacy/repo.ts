import type { PoolClient } from "pg";
import type { UserRole } from "@/features/auth/types";
import { queryOne } from "@/lib/db";

export const REQUEST_TYPES = ["correct", "export", "delete"] as const;
export type DataRequestType = (typeof REQUEST_TYPES)[number];

export interface DataRequestRow {
  id: string;
  personId: string;
  personName: string;
  personRole: UserRole;
  type: DataRequestType;
  detail: string;
  status: "open" | "in_progress" | "completed" | "rejected";
  dueOn: string;
  answer: string;
  createdAt: Date;
  closedAt: Date | null;
}

const REQUESTS = `
  SELECT d.id, d.person_id AS "personId", p.full_name AS "personName", p.role AS "personRole", d.type, d.detail,
         d.status, d.due_on::text AS "dueOn", d.answer, d.created_at AS "createdAt", d.closed_at AS "closedAt"
  FROM data_requests d JOIN profiles p ON p.id = d.person_id`;

/** Open ones first, the soonest due at the top. Row level security leaves everyone but an admin with their own. */
export async function listDataRequests(client: PoolClient, personId?: string): Promise<DataRequestRow[]> {
  const result = await client.query<DataRequestRow>(
    `${REQUESTS} WHERE $1::uuid IS NULL OR d.person_id = $1
     ORDER BY d.closed_at IS NOT NULL, CASE WHEN d.closed_at IS NULL THEN d.due_on END, d.closed_at DESC, d.id`,
    [personId ?? null]
  );
  return result.rows;
}

export function getDataRequest(client: PoolClient, id: string): Promise<DataRequestRow | null> {
  return queryOne<DataRequestRow>(client, `${REQUESTS} WHERE d.id = $1`, [id]);
}

export interface RetentionRule {
  id: string;
  recordType: string;
  days: number;
}
export interface RetentionRun {
  id: string;
  at: Date;
  dryRun: boolean;
  removed: Record<string, number>;
}

export async function listRetention(client: PoolClient): Promise<{ rules: RetentionRule[]; runs: RetentionRun[] }> {
  const rules = await client.query<RetentionRule>(
    `SELECT id, record_type AS "recordType", keep_days AS days FROM retention_rules ORDER BY record_type`
  );
  const runs = await client.query<RetentionRun>(
    `SELECT id, ran_at AS at, dry_run AS "dryRun", removed_counts AS removed FROM retention_runs ORDER BY ran_at DESC LIMIT 5`
  );
  return { rules: rules.rows, runs: runs.rows };
}

export interface NoticeVersion {
  version: string;
  publishedAt: Date;
  en: string;
  hi: string;
}

/** Newest first. A version is never changed: a new one takes its place and the old one stays readable. */
export async function listNotices(client: PoolClient): Promise<NoticeVersion[]> {
  const result = await client.query<NoticeVersion>(
    `SELECT version, max(published_at) AS "publishedAt",
            COALESCE(max(body) FILTER (WHERE language = 'en'), '') AS en,
            COALESCE(max(body) FILTER (WHERE language = 'hi'), '') AS hi
     FROM notices GROUP BY version ORDER BY max(published_at) DESC, version DESC`
  );
  return result.rows;
}

/**
 * One person's data as a file. Someone downloading their own gets what they may see, so work that has ended names no startup.
 * An admin's copy has all of it.
 */
export async function collectPersonalData(client: PoolClient, personId: string): Promise<object> {
  const list = (sql: string) => `COALESCE((SELECT jsonb_agg(to_jsonb(x)) FROM (${sql}) x), '[]'::jsonb)`;
  const row = await queryOne<{ data: object }>(
    client,
    `SELECT jsonb_build_object(
       'account', (SELECT to_jsonb(x) FROM (
          SELECT full_name AS name, role, language, status, created_at AS joined, adult_confirmed_at AS confirmed_18_or_over,
                 accepted_notice_version AS notice_version FROM profiles WHERE id = $1) x),
       'email', (SELECT email FROM contact_emails WHERE person_id = $1),
       'phone', (SELECT phone FROM contact_phones WHERE person_id = $1),
       'optional_uses', ${list(`SELECT purpose, choice, notice_version, recorded_at FROM consents WHERE person_id = $1 ORDER BY recorded_at`)},
       'data_requests', ${list(`SELECT type, detail, status, answer, due_on, created_at, closed_at FROM data_requests WHERE person_id = $1 ORDER BY created_at`)},
       'sign_ins', ${list(`SELECT user_agent_summary AS device, created_at, last_seen_at, revoked_at FROM auth_sessions WHERE person_id = $1 ORDER BY created_at`)},
       'mentor_profile', (SELECT to_jsonb(x) FROM (SELECT headline, expertise, verticals FROM mentor_profiles WHERE mentor_id = $1) x),
       'free_times', ${list(`SELECT kind, weekday, specific_date, start_time, end_time FROM mentor_availability WHERE mentor_id = $1`)},
       'founder_of', ${list(`SELECT s.name FROM startup_members m JOIN startups s ON s.id = m.startup_id WHERE m.founder_id = $1 ORDER BY s.name`)},
       'looks_after', ${list(`SELECT name FROM startups WHERE portfolio_manager_id = $1 ORDER BY name`)},
       'mentoring', ${list(`SELECT s.name AS startup, ma.kind, ma.starts_on, ma.ends_on, ma.status FROM mentor_assignments ma
          LEFT JOIN startups s ON s.id = ma.startup_id WHERE ma.mentor_id = $1 ORDER BY ma.starts_on`)},
       'requests_for_help', ${list(`SELECT need, status, created_at FROM specialist_requests WHERE requested_by = $1 ORDER BY created_at`)},
       'sessions', ${list(`SELECT f.title, f.starts_at, f.outcome FROM session_facts f
          WHERE f.mentor_id = $1 OR f.startup_id IN (SELECT startup_id FROM startup_members WHERE founder_id = $1) ORDER BY f.starts_at`)},
       'notes_written', ${list(`SELECT s.title AS session, s.starts_at, n.recorded_at, n.body FROM session_notes n
          LEFT JOIN sessions s ON s.id = n.session_id WHERE n.author_id = $1 ORDER BY n.recorded_at`)},
       'replaced_versions_of_notes', ${list(`SELECT body, created_at FROM session_note_conflicts WHERE author_id = $1 ORDER BY created_at`)},
       'actions', ${list(`SELECT action, due_on, done_at FROM next_actions WHERE owner_id = $1 ORDER BY due_on`)},
       'report_notes', ${list(`SELECT month, body FROM report_notes WHERE author_id = $1 ORDER BY month`)}
     ) AS data`,
    [personId]
  );
  return row?.data ?? {};
}
