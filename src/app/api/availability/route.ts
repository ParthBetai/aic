import { userRoute } from "@/features/auth/guard";
import { availabilitySchema } from "@/features/mentoring/schemas";

export const POST = userRoute(availabilitySchema, async ({ user, input, client, dict }) => {
  const weekly = input.kind === "recurring";
  await client.query(
    `INSERT INTO mentor_availability (mentor_id, kind, weekday, specific_date, start_time, end_time)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      user.id,
      input.kind,
      weekly ? new Date(input.date).getUTCDay() : null,
      weekly ? null : input.date,
      input.from,
      input.to,
    ]
  );
  return { message: dict.page.changesSaved };
});
