import { z } from "zod";
import { AppError, userRoute } from "@/features/auth/guard";
import { exportPerson } from "@/features/privacy/export";

export const POST = userRoute(z.object({}), ({ user, id, client }) => {
  if (user.role !== "admin") throw new AppError("noAccess", undefined, 403);
  return exportPerson(client, user.id, id);
});
