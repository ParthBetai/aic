import { userRoute } from "@/features/auth/guard";
import { figuresSchema } from "@/features/startups/schemas";

export const POST = userRoute(figuresSchema, async ({ input, id, client, dict }) => {
  await client.query(
    `INSERT INTO startup_finances (startup_id, financial_year, annual_revenue_inr, external_funding_to_date_inr)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (startup_id, financial_year) DO UPDATE
       SET annual_revenue_inr = EXCLUDED.annual_revenue_inr,
           external_funding_to_date_inr = EXCLUDED.external_funding_to_date_inr`,
    [id, input.year, input.revenue, input.funding]
  );
  return { message: dict.page.changesSaved };
});
