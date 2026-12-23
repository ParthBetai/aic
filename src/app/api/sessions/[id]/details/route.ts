import { AppError, userRoute } from "@/features/auth/guard";
import { assertStaff, warnAboutTime } from "@/features/sessions/schedule";
import { sessionDetailsSchema } from "@/features/sessions/schemas";
import { queryOne } from "@/lib/db";

export const POST = userRoute(sessionDetailsSchema, async ({ user, input, id, client, dict }) => {
  assertStaff(user);
  const before = await queryOne<{ assignment_id: string; starts_at: Date; duration_minutes: number; status: string }>(
    client,
    `SELECT assignment_id, starts_at, duration_minutes, status FROM sessions WHERE id = $1 FOR UPDATE`,
    [id]
  );
  if (!before) throw new AppError("noAccess", undefined, 403);
  if (before.status === "planned" && input.durationMinutes > before.duration_minutes) {
    await warnAboutTime(client, dict, {
      assignmentId: before.assignment_id,
      startsAt: before.starts_at,
      minutes: input.durationMinutes,
      sessionId: id,
      confirmed: input.confirmed,
    });
  }
  await client.query(
    `UPDATE sessions SET title = $2, duration_minutes = $3, mode = $4, place_or_link = $5, plan = $6 WHERE id = $1`,
    [id, input.title, input.durationMinutes, input.mode, input.place, input.plan]
  );
  return { message: dict.page.changesSaved };
});
