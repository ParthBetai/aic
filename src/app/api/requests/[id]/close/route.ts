import { AppError, userRoute } from "@/features/auth/guard";
import { requestCloseSchema } from "@/features/requests/schemas";

/** An admin declines with a reason the founder can read. Anyone else who may change it withdraws it. */
export const POST = userRoute(requestCloseSchema, async ({ user, input, id, client, dict }) => {
  const declines = user.role === "admin";
  if (declines && !input.reason) throw new AppError("required", "reason");
  // The mentor may be accepting at this moment. The lock makes this wait, and then see the answer.
  await client.query(`SELECT 1 FROM specialist_requests WHERE id = $1 FOR UPDATE`, [id]);
  const result = await client.query(
    `UPDATE specialist_requests r
     SET status = $2, decline_reason = COALESCE($3, decline_reason),
         decided_by = COALESCE($4, decided_by), decided_at = CASE WHEN $4::uuid IS NULL THEN decided_at ELSE now() END
     WHERE r.id = $1 AND r.status NOT IN ('declined', 'withdrawn')
       AND NOT EXISTS (SELECT 1 FROM mentor_assignments ma
                       WHERE ma.specialist_request_id = r.id AND ma.status IN ('active', 'ended'))`,
    [id, declines ? "declined" : "withdrawn", declines ? input.reason : null, declines ? user.id : null]
  );
  if (result.rowCount === 0) throw new AppError("noAccess", undefined, 403);
  return { message: dict.requests.closed };
});
