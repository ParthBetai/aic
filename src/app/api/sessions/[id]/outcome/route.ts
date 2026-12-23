import { AppError, userRoute } from "@/features/auth/guard";
import { assertStaff } from "@/features/sessions/schedule";
import { sessionOutcomeSchema } from "@/features/sessions/schemas";

export const POST = userRoute(sessionOutcomeSchema, async ({ user, input, id, client, dict }) => {
  assertStaff(user);
  const result = await client.query(`UPDATE sessions SET status = $2 WHERE id = $1 AND status <> 'cancelled'`, [
    id,
    input.status,
  ]);
  if (result.rowCount === 0) throw new AppError("noAccess", undefined, 403);
  return { message: dict.page.changesSaved };
});
