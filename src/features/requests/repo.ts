import type { PoolClient } from "pg";
import { listAvailability, listMentors } from "@/features/mentoring/repo";
import type { Candidate } from "@/features/requests/suggest";
import type { Stage, Vertical } from "@/features/startups/repo";
import { queryOne } from "@/lib/db";
import { istDay } from "@/lib/format";

/**
 * choose: AIC picks a mentor. approve: an admin decides. asked: the mentor has two days to answer.
 * refused and unanswered: back with AIC to pick someone else. finished: the mentor said yes, and that time is over.
 */
export type RequestState =
  | "choose" | "approve" | "asked" | "unanswered" | "refused" | "accepted" | "finished" | "declined" | "withdrawn";

export interface RequestRow {
  id: string;
  need: string;
  startupId: string;
  startupName: string;
  stage: Stage;
  vertical: Vertical;
  hasManager: boolean;
  mentorId: string | null;
  mentorName: string | null;
  declineReason: string | null;
  createdAt: Date;
  state: RequestState;
  /** When it reached this state. */
  since: Date;
}

const SHOWN_AFTER_DECLINE_MS = 30 * 24 * 60 * 60 * 1000;
/** The portfolio manager is not told otherwise, so an admin's reason stays in the list for a month. */
export const isListed = (request: RequestRow, now = new Date()): boolean =>
  isOpen(request) || (request.state === "declined" && now.getTime() - request.since.getTime() < SHOWN_AFTER_DECLINE_MS);

/** Someone still has to choose, decide or answer. */
export const isOpen = (request: RequestRow): boolean =>
  !["accepted", "finished", "declined", "withdrawn"].includes(request.state);

// Saying yes sets the first day of the assignment, so that is the day it was accepted.
const REQUESTS = `
  SELECT r.id, r.need, s.id AS "startupId", s.name AS "startupName", s.stage, s.vertical,
         EXISTS (SELECT 1 FROM profiles m WHERE m.id = s.portfolio_manager_id AND m.status = 'active') AS "hasManager",
         r.proposed_mentor_id AS "mentorId", p.full_name AS "mentorName", r.decline_reason AS "declineReason",
         r.created_at AS "createdAt", x.state,
         CASE x.state WHEN 'choose' THEN r.created_at WHEN 'unanswered' THEN a.invited_at WHEN 'asked' THEN a.invited_at
              WHEN 'refused' THEN a.updated_at WHEN 'accepted' THEN a.starts_on::timestamp AT TIME ZONE 'Asia/Kolkata'
              WHEN 'finished' THEN LEAST(a.ended_at, a.ends_on::timestamp AT TIME ZONE 'Asia/Kolkata')
              ELSE r.updated_at END AS since
  FROM specialist_requests r
  JOIN startups s ON s.id = r.startup_id
  LEFT JOIN profiles p ON p.id = r.proposed_mentor_id
  LEFT JOIN LATERAL (
    SELECT ma.status, ma.invited_at, ma.updated_at, ma.starts_on, ma.ends_on, ma.ended_at FROM mentor_assignments ma
    WHERE ma.specialist_request_id = r.id AND ma.mentor_id = r.proposed_mentor_id
    ORDER BY ma.created_at DESC LIMIT 1
  ) a ON r.status = 'approved'
  CROSS JOIN LATERAL (
    SELECT CASE
      WHEN r.status IN ('declined', 'withdrawn') THEN r.status
      WHEN r.status = 'mentor proposed' THEN 'approve'
      WHEN a.status = 'invited' AND a.invited_at + INTERVAL '2 days' <= now() THEN 'unanswered'
      WHEN a.status = 'invited' THEN 'asked'
      WHEN a.status = 'declined by mentor' THEN 'refused'
      WHEN assignment_is_live(a.status, a.ends_on) THEN 'accepted'
      WHEN a.status IN ('active', 'ended') THEN 'finished'
      ELSE 'choose'
    END AS state
  ) x`;

/** Newest first. Row level security decides whose requests these are. */
export async function listRequests(client: PoolClient): Promise<RequestRow[]> {
  return (await client.query<RequestRow>(`${REQUESTS} ORDER BY r.created_at DESC, r.id`)).rows;
}

export function getRequest(client: PoolClient, id: string): Promise<RequestRow | null> {
  return queryOne<RequestRow>(client, `${REQUESTS} WHERE r.id = $1`, [id]);
}

/** Every active mentor who is not already working with the startup, or asked and not free to take this on. */
export async function listCandidates(client: PoolClient, request: RequestRow): Promise<Candidate[]> {
  const workload = await client.query<{ mentorId: string; startupsNow: number; helpedBefore: number }>(
    `SELECT mentor_id AS "mentorId", startups_now AS "startupsNow", helped_before AS "helpedBefore" FROM mentor_workload()`
  );
  const taken = await client.query<{ id: string }>(
    `SELECT mentor_id AS id FROM mentor_assignments
     WHERE (startup_id = $1 AND assignment_is_live(status, ends_on))
        OR (specialist_request_id = $2 AND status IN ('invited', 'declined by mentor'))`,
    [request.startupId, request.id]
  );
  const excluded = new Set(taken.rows.map((row) => row.id));
  const today = istDay();
  const candidates: Candidate[] = [];
  for (const mentor of await listMentors(client)) {
    if (excluded.has(mentor.id)) continue;
    const load = workload.rows.find((row) => row.mentorId === mentor.id);
    const slots = (await listAvailability(client, mentor.id)).filter(
      (slot) => slot.kind === "recurring" || (slot.kind === "available_override" && (slot.date ?? "") >= today)
    );
    candidates.push({ ...mentor, slots, startupsNow: load?.startupsNow ?? 0, helpedBefore: load?.helpedBefore ?? 0 });
  }
  return candidates;
}

export interface Invitation {
  id: string;
  need: string;
  stage: Stage;
  vertical: Vertical;
  invitedAt: Date;
}

export async function listInvitations(client: PoolClient): Promise<Invitation[]> {
  const result = await client.query<Invitation>(
    `SELECT assignment_id AS id, need, stage, vertical, invited_at AS "invitedAt" FROM my_invitations()`
  );
  return result.rows;
}
