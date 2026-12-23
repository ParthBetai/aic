import { AppError, userRoute } from "@/features/auth/guard";
import { actionDoneSchema } from "@/features/sessions/schemas";

export const POST = userRoute(actionDoneSchema, async ({ input, id, client }) => {
  const result = await client.query(
    `UPDATE next_actions SET done_at = CASE WHEN $2 THEN COALESCE(done_at, now()) END WHERE id = $1`,
    [id, input.done]
  );
  if (result.rowCount === 0) throw new AppError("noAccess", undefined, 403);
  return {};
});
