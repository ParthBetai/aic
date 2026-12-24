import { AppError, userRoute } from "@/features/auth/guard";
import { notifyRequest } from "@/features/requests/notify";
import { invitationAnswerSchema } from "@/features/requests/schemas";
import { queryOne } from "@/lib/db";

export const POST = userRoute(invitationAnswerSchema, async ({ user, input, id, client, afterSave }) => {
  // AIC may be choosing someone else at this moment. Whoever comes second sees what the first one did.
  await client.query(`SELECT hold_request($1)`, [id]);
  const answered = await queryOne<{ requestId: string }>(
    client,
    `UPDATE mentor_assignments SET status = $2 WHERE id = $1 AND mentor_id = $3 AND status = 'invited'
     RETURNING specialist_request_id AS "requestId"`,
    [id, input.accept ? "active" : "declined by mentor", user.id]
  );
  if (!answered) throw new AppError("invitation_closed", undefined, 409);
  if (input.accept) {
    afterSave(async () => {
      await notifyRequest(answered.requestId, "founder", "accepted", "/help");
      await notifyRequest(answered.requestId, "portfolio_manager", "accepted", `/requests/${answered.requestId}`);
    });
  }
  return {};
});
