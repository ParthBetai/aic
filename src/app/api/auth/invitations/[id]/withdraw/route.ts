import { z } from "zod";
import { AppError, userRoute } from "@/features/auth/guard";
import { writeAuditEvent } from "@/features/auth/repo";

export const POST = userRoute(z.object({}), async ({ user, id, client, dict }) => {
  const result = await client.query(
    `UPDATE invitations SET revoked_at = now() WHERE id = $1 AND accepted_at IS NULL AND revoked_at IS NULL`,
    [id]
  );
  if (!result.rowCount) throw new AppError("noAccess", undefined, 403);
  await writeAuditEvent(client, { actorId: user.id, action: "invitation_withdrawn", recordType: "invitations", recordId: id });
  return { message: dict.people.withdrawn };
});
