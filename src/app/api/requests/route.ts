import { STAFF, userRoute } from "@/features/auth/guard";
import { requestCreateSchema } from "@/features/requests/schemas";
import { queryOne } from "@/lib/db";

export const POST = userRoute(requestCreateSchema, async ({ user, input, client, dict }) => {
  const request = await queryOne<{ id: string }>(
    client,
    `INSERT INTO specialist_requests (startup_id, need, requested_by) VALUES ($1, $2, $3) RETURNING id`,
    [input.startupId, input.need, user.id]
  );
  return STAFF.includes(user.role) ? { next: `/requests/${request?.id}` } : { message: dict.requests.sent };
});
