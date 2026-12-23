import { userRoute } from "@/features/auth/guard";
import { savePhone } from "@/features/people/details";
import { ownDetailsSchema } from "@/features/privacy/schemas";

export const POST = userRoute(ownDetailsSchema, async ({ user, input, client, dict }) => {
  await client.query(`UPDATE profiles SET full_name = $2 WHERE id = $1`, [user.id, input.fullName]);
  await savePhone(client, user.id, input.phone);
  return { message: dict.page.changesSaved };
});
