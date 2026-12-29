import type { PoolClient } from "pg";
import type { UserRole } from "@/features/auth/types";
import { queryOne } from "@/lib/db";

export type Outcome = "held" | "missed" | "to_come" | "needs_update" | "cancelled";

/** As the database keeps it. "To come" and "needs an update" are both a planned session. */
export const recorded = (outcome: Outcome) => (outcome === "held" || outcome === "missed" ? outcome : "planned");

export interface SessionRow {
  id: string;
  title: string;
  startsAt: Date;
  outcome: Outcome;
  startupId: string;
  startupName: string;
  mentorName: string | null;
  suggestedStartsAt: Date | null;
}

/** Every list of sessions reads this, so a list can never disagree with a count of the same view. */
export async function listSessions(
  client: PoolClient,
  where: string,
  params: ReadonlyArray<unknown>,
  order: "ASC" | "DESC",
  limit: number | null = null
): Promise<SessionRow[]> {
  const result = await client.query<SessionRow>(
    `SELECT f.id, f.title, f.starts_at AS "startsAt", f.outcome, f.startup_id AS "startupId",
            f.startup_name AS "startupName", p.full_name AS "mentorName",
            f.suggested_starts_at AS "suggestedStartsAt"
     FROM session_facts f LEFT JOIN profiles p ON p.id = f.mentor_id
     WHERE ${where}
     ORDER BY f.starts_at ${order}, f.id LIMIT ${limit ?? "ALL"}`,
    [...params]
  );
  return result.rows;
}

export interface SessionDetail extends SessionRow {
  assignmentId: string;
  mentorId: string;
  durationMinutes: number;
  mode: "online" | "in person";
  place: string;
  plan: string;
  cancelReason: string | null;
  note: { body: string; version: number; nothing: boolean };
}

export function getSession(client: PoolClient, id: string): Promise<SessionDetail | null> {
  return queryOne<SessionDetail>(
    client,
    `SELECT f.id, f.title, f.starts_at AS "startsAt", f.outcome, f.startup_id AS "startupId",
            f.startup_name AS "startupName", p.full_name AS "mentorName",
            f.suggested_starts_at AS "suggestedStartsAt", f.assignment_id AS "assignmentId",
            f.mentor_id AS "mentorId", f.duration_minutes AS "durationMinutes",
            s.mode, s.place_or_link AS place, s.plan, s.cancel_reason AS "cancelReason",
            json_build_object('body', COALESCE(n.body, ''), 'version', COALESCE(n.version, 0),
                              'nothing', COALESCE(n.nothing_to_follow_up, false)) AS note
     FROM session_facts f
     JOIN sessions s ON s.id = f.id
     LEFT JOIN profiles p ON p.id = f.mentor_id
     LEFT JOIN session_notes n ON n.session_id = f.id
     WHERE f.id = $1`,
    [id]
  );
}

export interface Participant {
  id: string;
  name: string;
  role: UserRole;
}

/** The founders, and the mentor while they work together: the people who can own a next action. */
export async function listParticipants(client: PoolClient, assignmentId: string): Promise<Participant[]> {
  const result = await client.query<Participant>(
    `SELECT p.id, p.full_name AS name, p.role
     FROM mentor_assignments ma
     JOIN profiles p ON (p.id = ma.mentor_id AND assignment_is_live(ma.status, ma.ends_on))
       OR p.id IN (SELECT sm.founder_id FROM startup_members sm WHERE sm.startup_id = ma.startup_id)
     WHERE ma.id = $1 AND p.status = 'active'
     ORDER BY p.role, p.full_name`,
    [assignmentId]
  );
  return result.rows;
}

export interface ActionRow {
  id: string;
  action: string;
  ownerId: string;
  ownerName: string | null;
  dueOn: string;
  done: boolean;
}

const ACTION_COLUMNS = `a.id, a.action, a.owner_id AS "ownerId", p.full_name AS "ownerName",
  a.due_on::text AS "dueOn", a.done_at IS NOT NULL AS done`;

export async function listActions(client: PoolClient, sessionId: string): Promise<ActionRow[]> {
  const result = await client.query<ActionRow>(
    `SELECT ${ACTION_COLUMNS} FROM next_actions a LEFT JOIN profiles p ON p.id = a.owner_id
     WHERE a.session_id = $1 ORDER BY a.due_on, a.id`,
    [sessionId]
  );
  return result.rows;
}

/** Still open from earlier sessions between this startup and this mentor. */
export async function listUnfinished(client: PoolClient, sessionId: string): Promise<ActionRow[]> {
  const result = await client.query<ActionRow>(
    `SELECT ${ACTION_COLUMNS}
     FROM sessions here
     JOIN mentor_assignments ma ON ma.id = here.assignment_id
     JOIN mentor_assignments same ON same.startup_id = ma.startup_id AND same.mentor_id = ma.mentor_id
     JOIN sessions earlier ON earlier.assignment_id = same.id AND earlier.starts_at < here.starts_at
     JOIN next_actions a ON a.session_id = earlier.id
       -- One just finished stays for the day, so that the row does not vanish under the hand that pressed the button.
       AND (a.done_at IS NULL OR a.done_at > now() - INTERVAL '12 hours')
     LEFT JOIN profiles p ON p.id = a.owner_id
     WHERE here.id = $1 ORDER BY a.due_on, a.id`,
    [sessionId]
  );
  return result.rows;
}

export interface MoveRow {
  id: string;
  from: Date;
  to: Date;
  reason: string;
}

export async function listMoves(client: PoolClient, sessionId: string): Promise<MoveRow[]> {
  const result = await client.query<MoveRow>(
    `SELECT id, old_starts_at AS "from", new_starts_at AS "to", reason
     FROM session_changes WHERE session_id = $1 ORDER BY created_at DESC`,
    [sessionId]
  );
  return result.rows;
}

/** Only the words and the date: the startup is no longer this mentor's to see. */
export async function listEndedNotes(client: PoolClient): Promise<{ id: string; body: string; recordedAt: Date }[]> {
  const result = await client.query<{ id: string; body: string; recordedAt: Date }>(
    `SELECT n.id, n.body, n.recorded_at AS "recordedAt" FROM session_notes n
     WHERE n.author_id = app_uid() AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.id = n.session_id)
     ORDER BY n.recorded_at DESC`
  );
  return result.rows;
}

export interface LiveAssignment {
  id: string;
  startupId: string;
  startupName: string;
  mentorName: string;
  kind: "anchor" | "specialist";
}

export async function listLiveAssignments(client: PoolClient): Promise<LiveAssignment[]> {
  const result = await client.query<LiveAssignment>(
    `SELECT ma.id, s.id AS "startupId", s.name AS "startupName", p.full_name AS "mentorName", ma.kind
     FROM mentor_assignments ma
     JOIN startups s ON s.id = ma.startup_id
     JOIN profiles p ON p.id = ma.mentor_id
     WHERE assignment_is_live(ma.status, ma.ends_on) AND p.status = 'active'
     ORDER BY s.name, p.full_name`
  );
  return result.rows;
}
