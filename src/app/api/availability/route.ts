import { AppError, userRoute } from "@/features/auth/guard";
import { availabilitySchema } from "@/features/mentoring/schemas";

export const POST = userRoute(availabilitySchema, async ({ user, input, client, dict }) => {
  const weekly = input.kind === "recurring";
  const saved = await client.query(
    `INSERT INTO mentor_availability (mentor_id, kind, weekday, specific_date, start_time, end_time)
     SELECT id, $2, $3, $4, $5, $6 FROM profiles WHERE id = $1 AND role = 'mentor' AND status = 'active'`,
    [
      input.mentorId ?? user.id,
      input.kind,
      weekly ? new Date(input.date).getUTCDay() : null,
      weekly ? null : input.date,
      input.from,
      input.to,
    ]
  );
  if (!saved.rowCount) throw new AppError("noAccess", undefined, 403);
  return { message: dict.page.changesSaved };
});
