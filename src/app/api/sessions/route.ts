import { AppError, userRoute } from "@/features/auth/guard";
import { notifySession } from "@/features/sessions/notify";
import { assertStaff, warnAboutTime } from "@/features/sessions/schedule";
import { sessionCreateSchema } from "@/features/sessions/schemas";
import { queryOne } from "@/lib/db";

export const POST = userRoute(sessionCreateSchema, async ({ user, input, client, dict, afterSave }) => {
  assertStaff(user);
  await warnAboutTime(client, dict, {
    assignmentId: input.assignmentId,
    startsAt: input.startsAt,
    minutes: input.durationMinutes,
    sessionId: null,
    confirmed: input.confirmed,
  });
  const row = await queryOne<{ id: string }>(
    client,
    `INSERT INTO sessions (assignment_id, title, starts_at, duration_minutes, mode, place_or_link, plan, scheduled_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [
      input.assignmentId,
      input.title,
      input.startsAt,
      input.durationMinutes,
      input.mode,
      input.place,
      input.plan,
      user.id,
    ]
  );
  if (!row) throw new AppError("noAccess", undefined, 403);
  afterSave(() => notifySession(row.id, user.id, "scheduled"));
  return { next: `/sessions/${row.id}` };
});
