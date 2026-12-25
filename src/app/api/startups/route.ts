import { AppError, userRoute } from "@/features/auth/guard";
import { startupCreateSchema } from "@/features/startups/schemas";
import { queryOne } from "@/lib/db";

export const POST = userRoute(startupCreateSchema, async ({ input, client }) => {
  // Sent again after a lost answer, it would stand in the list twice, and no page removes one.
  const same = await queryOne(client, `SELECT 1 FROM startups WHERE cohort_id = $1 AND lower(trim(name)) = lower(trim($2))`, [
    input.cohortId,
    input.name,
  ]);
  if (same) throw new AppError("duplicate", "name");
  const row = await queryOne<{ id: string }>(
    client,
    `INSERT INTO startups (name, synopsis, product_status, cohort_id, stage, vertical, portfolio_manager_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [input.name, input.synopsis, input.productStatus, input.cohortId, input.stage, input.vertical, input.managerId]
  );
  if (!row) throw new AppError("noAccess", undefined, 403);
  return { next: `/startups/${row.id}` };
});
