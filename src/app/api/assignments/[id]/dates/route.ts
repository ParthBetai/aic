import { AppError, userRoute, Warnings } from "@/features/auth/guard";
import { assignmentDatesSchema } from "@/features/mentoring/schemas";
import { fill } from "@/i18n/fill";
import { queryOne } from "@/lib/db";
import { istDay } from "@/lib/format";

/** The database checks the length and the limit of three again, as it does for a new assignment. */
export const POST = userRoute(assignmentDatesSchema, async ({ user, input, id, client, dict }) => {
  if (user.role !== "admin") throw new AppError("noAccess", undefined, 403);
  const later = await queryOne<{ n: number }>(
    client,
    `SELECT count(*)::int AS n FROM session_facts
     WHERE assignment_id = $1 AND outcome = 'to_come' AND (starts_at AT TIME ZONE 'Asia/Kolkata')::date > $2`,
    [id, input.endsOn]
  );
  const warnings = [
    input.endsOn < istDay() ? dict.mentors.endIntro : null,
    later && later.n > 0 ? fill(dict.mentors.datesWarning, { n: later.n }) : null,
  ].filter((warning) => warning !== null);
  if (warnings.length > 0 && !input.confirmed) throw new Warnings(warnings);
  const saved = await client.query(
    `UPDATE mentor_assignments SET starts_on = $2, ends_on = $3, override_reason = NULLIF($4, '')
     WHERE id = $1 AND assignment_is_live(status, ends_on)`,
    [id, input.startsOn, input.endsOn, input.overrideReason]
  );
  if (!saved.rowCount) throw new AppError("noAccess", undefined, 403);
  return { message: dict.page.changesSaved };
});
