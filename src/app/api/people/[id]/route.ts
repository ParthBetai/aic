import { AppError, userRoute } from "@/features/auth/guard";
import { saveEmail, savePhone } from "@/features/people/details";
import { personDetailsSchema } from "@/features/privacy/schemas";

export const POST = userRoute(personDetailsSchema, async ({ user, input, id, client, dict }) => {
  if (user.role !== "admin") throw new AppError("noAccess", undefined, 403);
  const saved = await client.query(`UPDATE profiles SET full_name = $2 WHERE id = $1 AND status = 'active'`, [
    id,
    input.fullName,
  ]);
  if (!saved.rowCount) throw new AppError("noAccess", undefined, 404);
  await saveEmail(client, id, input.email);
  await savePhone(client, id, input.phone);
  return { message: dict.page.changesSaved };
});
