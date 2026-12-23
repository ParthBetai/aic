import { AppError, userRoute } from "@/features/auth/guard";
import { notifySession } from "@/features/sessions/notify";
import { assertStaff, warnAboutTime } from "@/features/sessions/schedule";
import { sessionMoveSchema } from "@/features/sessions/schemas";
import { queryOne } from "@/lib/db";

export const POST = userRoute(sessionMoveSchema, async ({ user, input, id, client, dict, afterSave }) => {
  assertStaff(user);
  const before = await queryOne<{ assignment_id: string; starts_at: Date; duration_minutes: number }>(
    client,
    `SELECT assignment_id, starts_at, duration_minutes FROM sessions WHERE id = $1 FOR UPDATE`,
    [id]
  );
  if (!before) throw new AppError("noAccess", undefined, 403);
  if (before.starts_at.getTime() !== input.startsAt.getTime()) {
    await warnAboutTime(client, dict, {
      assignmentId: before.assignment_id,
      startsAt: input.startsAt,
      minutes: before.duration_minutes,
      sessionId: id,
      confirmed: input.confirmed,
    });
    // The database writes the history row itself and refuses a move without this reason.
    await client.query(`SELECT set_config('app.change_reason', $1, true)`, [input.reason]);
    await client.query(`UPDATE sessions SET starts_at = $2 WHERE id = $1`, [id, input.startsAt]);
    afterSave(() => notifySession(id, user.id, "moved"));
  }
  return { message: dict.page.changesSaved };
});
