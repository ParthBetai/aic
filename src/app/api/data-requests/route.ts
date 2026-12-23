import { APP_CONFIG } from "@/config/app";
import { AppError, userRoute } from "@/features/auth/guard";
import { dataRequestSchema } from "@/features/privacy/schemas";

export const POST = userRoute(dataRequestSchema, async ({ user, input, client, dict }) => {
  const result = await client.query(
    `INSERT INTO data_requests (person_id, type, detail, due_on)
     SELECT $1, $2, $3, (now() AT TIME ZONE 'Asia/Kolkata')::date + $4::int
     WHERE $2 <> 'delete' OR NOT EXISTS (
       SELECT 1 FROM data_requests WHERE person_id = $1 AND type = 'delete' AND closed_at IS NULL)`,
    [user.id, input.type, input.detail, APP_CONFIG.dataRequestDueDays]
  );
  if (!result.rowCount) throw new AppError("alreadyAsked", "type");
  return { message: dict.privacy.requestSent };
});
