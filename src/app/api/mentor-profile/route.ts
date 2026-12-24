import { AppError, userRoute } from "@/features/auth/guard";
import { mentorProfileSchema } from "@/features/mentoring/schemas";

export const POST = userRoute(mentorProfileSchema, async ({ user, input, client, dict }) => {
  const saved = await client.query(
    `INSERT INTO mentor_profiles (mentor_id, headline, expertise, verticals)
     SELECT id, $2, $3, $4 FROM profiles WHERE id = $1 AND role = 'mentor' AND status = 'active'
     ON CONFLICT (mentor_id) DO UPDATE
       SET headline = EXCLUDED.headline, expertise = EXCLUDED.expertise, verticals = EXCLUDED.verticals`,
    [input.mentorId ?? user.id, input.headline, input.expertise, input.verticals]
  );
  if (!saved.rowCount) throw new AppError("noAccess", undefined, 403);
  return { message: dict.page.changesSaved };
});
