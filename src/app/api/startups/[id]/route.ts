import { AppError, userRoute } from "@/features/auth/guard";
import { startupUpdateSchema } from "@/features/startups/schemas";

const COLUMN = {
  name: "name",
  synopsis: "synopsis",
  productStatus: "product_status",
  cohortId: "cohort_id",
  stage: "stage",
  vertical: "vertical",
  status: "status",
  managerId: "portfolio_manager_id",
} as const;

export const POST = userRoute(startupUpdateSchema, async ({ input, id, client }) => {
  const sent = (Object.keys(COLUMN) as Array<keyof typeof COLUMN>).filter((field) => input[field] !== undefined);
  if (sent.length > 0) {
    const result = await client.query(
      `UPDATE startups SET ${sent.map((field, i) => `${COLUMN[field]} = $${i + 2}`).join(", ")} WHERE id = $1`,
      [id, ...sent.map((field) => input[field])]
    );
    if (result.rowCount === 0) throw new AppError("noAccess", undefined, 403);
  }
  return { next: `/startups/${id}` };
});
