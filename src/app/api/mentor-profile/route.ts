import { userRoute } from "@/features/auth/guard";
import { mentorProfileSchema } from "@/features/mentoring/schemas";

export const POST = userRoute(mentorProfileSchema, async ({ user, input, client, dict }) => {
  await client.query(
    `INSERT INTO mentor_profiles (mentor_id, headline, expertise, verticals) VALUES ($1, $2, $3, $4)
     ON CONFLICT (mentor_id) DO UPDATE
       SET headline = EXCLUDED.headline, expertise = EXCLUDED.expertise, verticals = EXCLUDED.verticals`,
    [user.id, input.headline, input.expertise, input.verticals]
  );
  return { message: dict.page.changesSaved };
});
