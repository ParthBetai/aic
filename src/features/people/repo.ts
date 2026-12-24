import type { PoolClient } from "pg";
import type { UserRole } from "@/features/auth/types";
import { queryOne } from "@/lib/db";

/** Stands where a name was, in every language. */
export const ERASED_NAME = "—";

export interface PersonRow {
  id: string;
  name: string;
  role: UserRole;
  status: "invited" | "active" | "closed";
  language: string;
  email: string | null;
  phone: string | null;
  createdAt: Date;
  closedAt: Date | null;
  noticeVersion: string | null;
}

const PEOPLE = `
  SELECT p.id, p.full_name AS name, p.role, p.status, p.language, ce.email, cp.phone,
         p.created_at AS "createdAt", p.closed_at AS "closedAt", p.accepted_notice_version AS "noticeVersion"
  FROM profiles p
  LEFT JOIN contact_emails ce ON ce.person_id = p.id
  LEFT JOIN contact_phones cp ON cp.person_id = p.id`;

/** For an admin. Everyone else gets the few people row level security lets them see. */
export async function listPeople(client: PoolClient): Promise<PersonRow[]> {
  return (await client.query<PersonRow>(`${PEOPLE} ORDER BY p.status = 'closed', lower(p.full_name), p.id`)).rows;
}

export function getPerson(client: PoolClient, id: string): Promise<PersonRow | null> {
  return queryOne<PersonRow>(client, `${PEOPLE} WHERE p.id = $1`, [id]);
}

/** Only the numbers this reader may see. For a portfolio manager: people of their startups who agreed to reminders by phone. */
export async function listPhones(client: PoolClient, people: ReadonlyArray<string>): Promise<Map<string, string>> {
  const { rows } = await client.query<{ id: string; phone: string }>(
    `SELECT person_id AS id, phone FROM contact_phones WHERE person_id = ANY($1::uuid[])`,
    [people]
  );
  return new Map(rows.map((row) => [row.id, row.phone]));
}

export interface StartupChoice {
  id: string;
  name: string;
  isFounder: boolean;
}

/** Every startup, and whether this person is one of its founders. */
export async function listStartupChoices(client: PoolClient, personId: string): Promise<StartupChoice[]> {
  const { rows } = await client.query<StartupChoice>(
    `SELECT s.id, s.name,
            EXISTS (SELECT 1 FROM startup_members m WHERE m.startup_id = s.id AND m.founder_id = $1) AS "isFounder"
     FROM startups s ORDER BY lower(s.name), s.id`,
    [personId]
  );
  return rows;
}

export interface OpenInvitation {
  id: string;
  email: string;
  role: UserRole;
  startupName: string | null;
  expiresAt: Date;
}

export async function listOpenInvitations(client: PoolClient): Promise<OpenInvitation[]> {
  const { rows } = await client.query<OpenInvitation>(
    `SELECT i.id, i.email_normalized AS email, i.role, s.name AS "startupName", i.expires_at AS "expiresAt"
     FROM invitations i LEFT JOIN startups s ON s.id = i.startup_id
     WHERE i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
     ORDER BY i.created_at DESC, i.id`
  );
  return rows;
}

export interface CurrentWork {
  mentoring: number;
  startups: number;
  memberships: number;
  sessions: number;
}

/** What stops if this person leaves or changes role. */
export async function getCurrentWork(client: PoolClient, id: string): Promise<CurrentWork> {
  const row = await queryOne<CurrentWork>(
    client,
    `SELECT (SELECT count(*) FROM mentor_assignments WHERE mentor_id = $1
               AND (assignment_is_live(status, ends_on) OR status = 'invited'))::int AS mentoring,
            (SELECT count(*) FROM startups WHERE portfolio_manager_id = $1 AND status = 'active')::int AS startups,
            (SELECT count(*) FROM startup_members WHERE founder_id = $1)::int AS memberships,
            (SELECT count(*) FROM session_facts WHERE mentor_id = $1 AND outcome = 'to_come')::int AS sessions`,
    [id]
  );
  return row ?? { mentoring: 0, startups: 0, memberships: 0, sessions: 0 };
}

/** Ends the person's part in everything that is still running. The records of what happened stay. */
export async function releaseWork(client: PoolClient, id: string): Promise<void> {
  await client.query(`UPDATE mentor_assignments SET status = 'ended' WHERE mentor_id = $1 AND status = 'active'`, [id]);
  await client.query(`DELETE FROM mentor_assignments WHERE mentor_id = $1 AND status = 'invited'`, [id]);
  await client.query(`UPDATE startups SET portfolio_manager_id = NULL WHERE portfolio_manager_id = $1`, [id]);
  await client.query(`DELETE FROM mentor_availability WHERE mentor_id = $1`, [id]);
  await client.query(`DELETE FROM mentor_profiles WHERE mentor_id = $1`, [id]);
}

export interface KeptUntil {
  account: Date;
  consents: Date;
  /** Null when the person was never part of a startup's records. */
  records: Date | null;
}

/** When each kind of record about this person goes, if the account closed on that day, or today. */
export async function getKeptUntil(client: PoolClient, id: string): Promise<KeptUntil | null> {
  return queryOne<KeptUntil>(
    client,
    `WITH period AS (SELECT record_type, make_interval(days => keep_days) AS keep FROM retention_periods()),
          person AS (SELECT COALESCE(closed_at, now()) AS closed FROM profiles WHERE id = $1)
     SELECT closed + (SELECT keep FROM period WHERE record_type = 'closed_accounts') AS account,
            closed + (SELECT keep FROM period WHERE record_type = 'consent_records') AS consents,
            (SELECT max(c.ends_on) FROM cohorts c JOIN startups s ON s.cohort_id = c.id
             WHERE s.id IN (SELECT startup_id FROM startup_members WHERE founder_id = $1
                            UNION SELECT startup_id FROM mentor_assignments WHERE mentor_id = $1)
            ) + (SELECT keep FROM period WHERE record_type = 'cohort_records') AS records
     FROM person`,
    [id]
  );
}

export interface ChangeRow {
  id: string;
  at: Date;
  who: string | null;
  action: string;
  recordType: string;
  recordId: string | null;
}

/** The newest entries of the audit log, which only admins can read and nobody can change. */
export async function listChanges(client: PoolClient, most: number): Promise<ChangeRow[]> {
  const result = await client.query<ChangeRow>(
    `SELECT a.id, a.occurred_at AS at, p.full_name AS who, a.action, a.record_type AS "recordType", a.record_id AS "recordId"
     FROM audit_log a LEFT JOIN profiles p ON p.id = a.actor_id ORDER BY a.occurred_at DESC, a.id LIMIT $1`,
    [most]
  );
  return result.rows;
}
