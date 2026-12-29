import type { PoolClient } from "pg";
import { listAssignments, type AssignmentRow } from "@/features/mentoring/repo";
import { countMonth, type CountRow } from "@/features/reports/counts";
import { isOpen, listRequests, type RequestRow } from "@/features/requests/repo";
import type { Outcome } from "@/features/sessions/repo";
import { listStartupSummaries, type StartupSummary } from "@/features/today/repo";

export interface JourneySession {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  outcome: Outcome;
  month: string;
  startupId: string;
  assignmentId: string;
  mentorId: string;
  mentorName: string | null;
  /** Past, and nobody has said what happened, or the notes are missing. Late after 48 hours. */
  needsWrapUp: boolean;
  late: boolean;
}

export interface JourneyAction {
  id: string;
  action: string;
  dueOn: string;
  ownerId: string;
  ownerName: string | null;
  sessionId: string;
  assignmentId: string;
  startupId: string;
}

export interface JourneyData {
  startups: StartupSummary[];
  assignments: AssignmentRow[];
  requests: RequestRow[];
  sessions: JourneySession[];
  actions: JourneyAction[];
  /** Null when the month has no session. */
  counts: CountRow | null;
}

async function listJourneySessions(client: PoolClient, month: string): Promise<JourneySession[]> {
  const result = await client.query<JourneySession>(
    `SELECT f.id, f.title, f.starts_at AS "startsAt", f.ends_at AS "endsAt", f.outcome, f.month,
            f.startup_id AS "startupId", f.assignment_id AS "assignmentId", f.mentor_id AS "mentorId",
            p.full_name AS "mentorName", f.needs_wrap_up AS "needsWrapUp", f.wrap_up_late AS late
     FROM session_facts f LEFT JOIN profiles p ON p.id = f.mentor_id
     WHERE f.outcome <> 'cancelled'
       AND (f.needs_wrap_up OR f.outcome = 'to_come' OR f.month = $1 OR f.starts_at > now() - INTERVAL '30 days')
     ORDER BY f.starts_at, f.id`,
    [month]
  );
  return result.rows;
}

async function listOpenActions(client: PoolClient): Promise<JourneyAction[]> {
  const result = await client.query<JourneyAction>(
    `SELECT a.id, a.action, a.due_on::text AS "dueOn", a.owner_id AS "ownerId", p.full_name AS "ownerName",
            s.id AS "sessionId", s.assignment_id AS "assignmentId", ma.startup_id AS "startupId"
     FROM next_actions a
     JOIN sessions s ON s.id = a.session_id
     JOIN mentor_assignments ma ON ma.id = s.assignment_id
     LEFT JOIN profiles p ON p.id = a.owner_id
     WHERE a.done_at IS NULL ORDER BY a.due_on, a.id`
  );
  return result.rows;
}

/** Row level security decides which of these a person gets. */
export async function loadJourneys(client: PoolClient, month: string): Promise<JourneyData> {
  return {
    startups: await listStartupSummaries(client, month),
    assignments: (await listAssignments(client, {})).filter((assignment) => assignment.live),
    requests: (await listRequests(client)).filter(isOpen),
    sessions: await listJourneySessions(client, month),
    actions: await listOpenActions(client),
    counts: (await countMonth(client, month)).total[0] ?? null,
  };
}
