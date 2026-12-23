import { AppError, userRoute } from "@/features/auth/guard";
import { retentionSchema } from "@/features/privacy/schemas";

export const POST = userRoute(retentionSchema, async ({ user, input, id, client, dict }) => {
  if (user.role !== "admin") throw new AppError("noAccess", undefined, 403);
  await client.query(`UPDATE retention_rules SET keep_days = $2, keep_for = $2::int || ' days' WHERE id = $1`, [id, input.days]);
  return { message: dict.page.changesSaved };
});
