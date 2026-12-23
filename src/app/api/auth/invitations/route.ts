import { jsonNoStore } from "@/features/auth/cookies";
import { openRoute } from "@/features/auth/guard";
import { inviteCreateSchema } from "@/features/auth/schemas";
import { createInvitation, getCurrentSessionUser } from "@/features/auth/service";
import { queryOne, withUserDb } from "@/lib/db";

export const POST = openRoute(inviteCreateSchema, async ({ input, dict }) => {
  const user = await getCurrentSessionUser();
  if (!user || user.role !== "admin" || !user.mfaVerified) return jsonNoStore({ error: dict.errors.noAccess }, 403);
  const attempt = await withUserDb(user.id, (client) =>
    queryOne<{ ok: boolean }>(client, `SELECT take_attempt('invite', 50, INTERVAL '1 hour') AS ok`, [])
  );
  if (!attempt?.ok) return jsonNoStore({ error: dict.errors.tooManyAttempts }, 429);
  const created = await createInvitation({ adminUserId: user.id, ...input });
  return jsonNoStore({ id: created.id, message: dict.auth.inviteSent }, 201);
});
