import type { PoolClient } from "pg";
import { MEASURES } from "@/features/reports/counts";
import type { Stage } from "@/features/startups/repo";
import type { StartupHealth } from "@/features/today/rules";

export interface LateSession {
  id: string;
  title: string;
  startupName: string;
  mentorName: string | null;
  endsAt: Date;
  /** Null once the mentor's work with the startup has ended: there is nobody to nudge. */
  mentorId: string | null;
  answered: boolean;
  nudgedAt: Date | null;
}

export async function listLateSessions(client: PoolClient): Promise<LateSession[]> {
  const result = await client.query<LateSession>(
    `SELECT f.id, f.title, f.startup_name AS "startupName", p.full_name AS "mentorName", f.ends_at AS "endsAt",
            CASE WHEN assignment_is_live(ma.status, ma.ends_on) THEN f.mentor_id END AS "mentorId",
            f.status = 'held' AS answered,
            (SELECT max(r.sent_at) FROM reminders r WHERE r.session_id = f.id AND r.kind LIKE 'nudge:%') AS "nudgedAt"
     FROM session_facts f
     JOIN mentor_assignments ma ON ma.id = f.assignment_id
     LEFT JOIN profiles p ON p.id = f.mentor_id
     WHERE f.wrap_up_late ORDER BY f.ends_at`
  );
  return result.rows;
}

export interface SuggestedTime {
  id: string;
  title: string;
  startupName: string;
  mentorName: string | null;
  suggestedAt: Date;
  since: Date;
}

export async function listSuggestedTimes(client: PoolClient): Promise<SuggestedTime[]> {
  const result = await client.query<SuggestedTime>(
    `SELECT f.id, f.title, f.startup_name AS "startupName", p.full_name AS "mentorName",
            f.suggested_starts_at AS "suggestedAt", s.suggested_at AS since
     FROM session_facts f JOIN sessions s ON s.id = f.id LEFT JOIN profiles p ON p.id = f.mentor_id
     WHERE f.suggested_starts_at IS NOT NULL AND f.status = 'planned'`
  );
  return result.rows;
}

export interface StartupSummary extends StartupHealth {
  id: string;
  name: string;
  stage: Stage;
  /** Matches the list the number opens. */
  planned: number;
  nextAt: Date | null;
}

export async function listStartupSummaries(client: PoolClient, month: string): Promise<StartupSummary[]> {
  const result = await client.query<StartupSummary>(
    `SELECT s.id, s.name, s.stage, s.created_at AS "createdAt",
            EXISTS (SELECT 1 FROM mentor_assignments ma
                    WHERE ma.startup_id = s.id AND assignment_is_live(ma.status, ma.ends_on)) AS "hasMentor",
            EXISTS (SELECT 1 FROM mentor_assignments ma
                    WHERE ma.startup_id = s.id AND ma.kind = 'anchor' AND assignment_is_live(ma.status, ma.ends_on)) AS "hasAnchor",
            (count(f.id) FILTER (WHERE f.wrap_up_late))::int AS waiting,
            max(f.starts_at) FILTER (WHERE f.outcome = 'held') AS "lastHeldAt",
            (count(f.id) FILTER (WHERE f.month = $1 AND f.assignment_kind = 'anchor'
                                 AND f.outcome IN ('held', 'to_come', 'needs_update')))::int AS "thisMonth",
            (count(f.id) FILTER (WHERE f.month = $1 AND ${MEASURES.planned}))::int AS planned,
            min(f.starts_at) FILTER (WHERE f.outcome = 'to_come') AS "nextAt"
     FROM startups s LEFT JOIN session_facts f ON f.startup_id = s.id
     WHERE s.status = 'active'
     GROUP BY s.id ORDER BY lower(s.name), s.id`,
    [month]
  );
  return result.rows;
}

export interface OwnAction {
  id: string;
  action: string;
  dueOn: string;
  sessionId: string;
  sessionTitle: string;
}

export async function listOwnActions(client: PoolClient): Promise<OwnAction[]> {
  const result = await client.query<OwnAction>(
    `SELECT a.id, a.action, a.due_on::text AS "dueOn", s.id AS "sessionId", s.title AS "sessionTitle"
     FROM next_actions a JOIN sessions s ON s.id = a.session_id
     WHERE a.owner_id = app_uid() AND a.done_at IS NULL ORDER BY a.due_on, a.id`
  );
  return result.rows;
}
