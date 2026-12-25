import { APP_CONFIG } from "@/config/app";
import { AppError, userRoute } from "@/features/auth/guard";
import { getMentor } from "@/features/mentoring/repo";
import { assignmentSchema } from "@/features/mentoring/schemas";
import { fill } from "@/i18n/fill";
import { queryOne } from "@/lib/db";

export const POST = userRoute(assignmentSchema, async ({ user, input, client, dict }) => {
  if (user.role !== "admin") throw new AppError("noAccess", undefined, 403);
  const active = await queryOne(client, `SELECT 1 FROM profiles WHERE id = $1 AND role = 'mentor' AND status = 'active'`, [
    input.mentorId,
  ]);
  if (!active) throw new AppError("mentorNotActive", "mentorId");

  // An earlier assignment whose last day has passed is over, though nobody pressed End.
  await client.query(
    `UPDATE mentor_assignments
     SET status = 'ended', ended_at = (ends_on + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'
     WHERE startup_id = $1 AND mentor_id = $2 AND kind = 'anchor' AND status = 'active'
       AND NOT assignment_is_live(status, ends_on)`,
    [input.startupId, input.mentorId]
  );
  await client.query(
    `INSERT INTO mentor_assignments (startup_id, mentor_id, kind, starts_on, ends_on, status, override_reason)
     VALUES ($1, $2, 'anchor', $3, ($3::date + make_interval(months => $4) - INTERVAL '1 day')::date, 'active', NULLIF($5, ''))`,
    [input.startupId, input.mentorId, input.startsOn, input.months, input.overrideReason]
  );
  const mentor = await getMentor(client, input.mentorId);
  const load = mentor?.anchorLoad ?? 0;
  const text = load < APP_CONFIG.anchorMinStartups ? dict.mentors.assignedLow : dict.mentors.assigned;
  const message = fill(text, { name: mentor?.name ?? "", n: load });
  return load < APP_CONFIG.anchorMinStartups ? { notice: message } : { message };
});
