import type { PoolClient } from "pg";
import type { AvailabilitySlot } from "@/features/mentoring/availability";
import { queryOne } from "@/lib/db";

export interface MentorRow {
  id: string;
  name: string;
  headline: string;
  expertise: string[];
  verticals: string[];
  active: boolean;
  anchorLoad: number;
}

const MENTOR_COLUMNS = `p.id, p.full_name AS name, p.status = 'active' AS active, COALESCE(mp.headline, '') AS headline,
  COALESCE(mp.expertise, '{}') AS expertise, COALESCE(mp.verticals, '{}') AS verticals,
  (SELECT count(*)::int FROM mentor_assignments ma WHERE ma.mentor_id = p.id AND ma.kind = 'anchor'
     AND assignment_is_live(ma.status, ma.ends_on)) AS "anchorLoad"
  FROM profiles p LEFT JOIN mentor_profiles mp ON mp.mentor_id = p.id
  WHERE p.role = 'mentor'`;

export async function listMentors(client: PoolClient): Promise<MentorRow[]> {
  const result = await client.query<MentorRow>(
    `SELECT ${MENTOR_COLUMNS} AND p.status = 'active' ORDER BY p.full_name`
  );
  return result.rows;
}

/** The load counts only what the reader can see, so show it to an admin or the mentor and nobody else. */
export function getMentor(client: PoolClient, id: string): Promise<MentorRow | null> {
  return queryOne<MentorRow>(client, `SELECT ${MENTOR_COLUMNS} AND p.id = $1`, [id]);
}

export interface SlotRow extends AvailabilitySlot {
  id: string;
}

export async function listAvailability(client: PoolClient, mentorId: string): Promise<SlotRow[]> {
  const result = await client.query<SlotRow>(
    `SELECT id, kind, weekday, specific_date::text AS date,
            to_char(start_time, 'HH24:MI') AS start, to_char(end_time, 'HH24:MI') AS "end"
     FROM mentor_availability WHERE mentor_id = $1
     ORDER BY kind = 'recurring' DESC, weekday, specific_date, start_time`,
    [mentorId]
  );
  return result.rows;
}

export interface AssignmentRow {
  id: string;
  startupId: string;
  startupName: string;
  mentorId: string;
  mentorName: string | null;
  headline: string;
  expertise: string[];
  kind: "anchor" | "specialist";
  startsOn: string;
  endsOn: string;
  /** Why the length is unusual, in an admin's words. */
  reason: string | null;
  live: boolean;
}

/** Give one of the two. Invitations a mentor has not accepted are left out. */
export async function listAssignments(
  client: PoolClient,
  by: { mentorId?: string; startupId?: string }
): Promise<AssignmentRow[]> {
  const result = await client.query<AssignmentRow>(
    `SELECT ma.id, s.id AS "startupId", s.name AS "startupName", ma.mentor_id AS "mentorId",
            p.full_name AS "mentorName", COALESCE(mp.headline, '') AS headline,
            COALESCE(mp.expertise, '{}') AS expertise, ma.kind,
            ma.starts_on::text AS "startsOn", ma.override_reason AS reason,
            LEAST(ma.ends_on, (ma.ended_at AT TIME ZONE 'Asia/Kolkata')::date)::text AS "endsOn",
            assignment_is_live(ma.status, ma.ends_on) AS live
     FROM mentor_assignments ma
     JOIN startups s ON s.id = ma.startup_id
     LEFT JOIN profiles p ON p.id = ma.mentor_id
     LEFT JOIN mentor_profiles mp ON mp.mentor_id = ma.mentor_id
     WHERE ma.status IN ('active', 'ended')
       AND ($1::uuid IS NULL OR ma.mentor_id = $1) AND ($2::uuid IS NULL OR ma.startup_id = $2)
     ORDER BY live DESC, ma.kind, ma.ends_on DESC, ma.id`,
    [by.mentorId ?? null, by.startupId ?? null]
  );
  return result.rows;
}
