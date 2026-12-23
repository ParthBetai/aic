import { z } from "zod";
import { AppError, userRoute } from "@/features/auth/guard";
import { notifySession } from "@/features/sessions/notify";
import { assertStaff } from "@/features/sessions/schedule";
import { fill } from "@/i18n/fill";
import { queryOne } from "@/lib/db";
import { istDay } from "@/lib/format";

/** One nudge a day at most, however many people press the button. */
export const POST = userRoute(z.object({}), async ({ user, id, client, dict, afterSave }) => {
  assertStaff(user);
  const session = await queryOne<{ mentorId: string; mentorName: string }>(
    client,
    `SELECT f.mentor_id AS "mentorId", p.full_name AS "mentorName"
     FROM session_facts f JOIN mentor_assignments ma ON ma.id = f.assignment_id JOIN profiles p ON p.id = f.mentor_id
     WHERE f.id = $1 AND f.wrap_up_late AND assignment_is_live(ma.status, ma.ends_on)`,
    [id]
  );
  if (!session) throw new AppError("noAccess", undefined, 403);
  const result = await client.query(
    `INSERT INTO reminders (session_id, recipient_id, kind) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [id, session.mentorId, `nudge:${istDay()}`]
  );
  if (result.rowCount) afterSave(() => notifySession(id, user.id, "noteDue", session.mentorId));
  return { message: fill(dict.today.nudged, { name: session.mentorName }) };
});
