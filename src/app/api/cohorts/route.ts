import { AppError, userRoute } from "@/features/auth/guard";
import { cohortSchema } from "@/features/startups/schemas";

export const POST = userRoute(cohortSchema, async ({ input, client, dict }) => {
  const result = input.id
    ? await client.query(`UPDATE cohorts SET name = $2, starts_on = $3, ends_on = $4 WHERE id = $1`, [
        input.id,
        input.name,
        input.startsOn,
        input.endsOn,
      ])
    : await client.query(`INSERT INTO cohorts (name, starts_on, ends_on) VALUES ($1, $2, $3)`, [
        input.name,
        input.startsOn,
        input.endsOn,
      ]);
  if (result.rowCount === 0) throw new AppError("noAccess", undefined, 403);
  return { message: dict.page.changesSaved };
});
