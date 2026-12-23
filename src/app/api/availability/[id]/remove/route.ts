import { z } from "zod";
import { AppError, userRoute } from "@/features/auth/guard";

export const POST = userRoute(z.object({}), async ({ id, client }) => {
  const result = await client.query(`DELETE FROM mentor_availability WHERE id = $1`, [id]);
  if (result.rowCount === 0) throw new AppError("noAccess", undefined, 403);
  return {};
});
