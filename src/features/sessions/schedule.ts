import type { PoolClient } from "pg";
import { AppError, Warnings } from "@/features/auth/guard";
import type { SessionUser } from "@/features/auth/types";
import { isWithinAvailability } from "@/features/mentoring/availability";
import { listAvailability } from "@/features/mentoring/repo";
import type { Dictionary } from "@/i18n/en";
import { queryOne } from "@/lib/db";

export function assertStaff(user: SessionUser): void {
  if (user.role !== "admin" && user.role !== "portfolio_manager") throw new AppError("noAccess", undefined, 403);
}

/** Asks once about a clash or an unusual time. The person may go ahead anyway. */
export async function warnAboutTime(
  client: PoolClient,
  dict: Dictionary,
  time: { assignmentId: string; startsAt: Date; minutes: number; sessionId: string | null; confirmed: boolean }
): Promise<void> {
  if (time.confirmed) return;
  const row = await queryOne<{ clashes: string[]; mentorId: string | null }>(
    client,
    `SELECT session_clashes($1, $2, $3, $4) AS clashes,
            (SELECT mentor_id FROM mentor_assignments WHERE id = $1) AS "mentorId"`,
    [time.assignmentId, time.startsAt, time.minutes, time.sessionId]
  );
  const slots = row?.mentorId ? await listAvailability(client, row.mentorId) : [];
  const warnings = [
    row?.clashes.includes("mentor") ? dict.sessions.warnClashMentor : null,
    row?.clashes.includes("startup") ? dict.sessions.warnClashStartup : null,
    isWithinAvailability(slots, time.startsAt, time.minutes) ? null : dict.sessions.warnOutside,
    time.startsAt < new Date() ? dict.sessions.warnPassed : null,
  ].filter((warning) => warning !== null);
  if (warnings.length > 0) throw new Warnings(warnings);
}
