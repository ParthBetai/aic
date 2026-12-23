import { AppError, userRoute } from "@/features/auth/guard";
import { notifySession } from "@/features/sessions/notify";
import { assertStaff } from "@/features/sessions/schedule";
import { sessionCancelSchema } from "@/features/sessions/schemas";

export const POST = userRoute(sessionCancelSchema, async ({ user, input, id, client, dict, afterSave }) => {
  assertStaff(user);
  const result = await client.query(
    `UPDATE sessions SET status = 'cancelled', cancel_reason = $2 WHERE id = $1 AND status = 'planned'`,
    [id, input.reason]
  );
  if (result.rowCount === 0) throw new AppError("session_not_planned");
  afterSave(() => notifySession(id, user.id, "cancelled"));
  return { message: dict.page.changesSaved };
});
