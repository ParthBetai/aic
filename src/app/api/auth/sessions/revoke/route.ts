import { clearSessionCookie, jsonNoStore } from "@/features/auth/cookies";
import { openRoute } from "@/features/auth/guard";
import { revokeOwnSessionById } from "@/features/auth/repo";
import { revokeSessionSchema } from "@/features/auth/schemas";
import { getCurrentSessionUser } from "@/features/auth/service";

export const POST = openRoute(revokeSessionSchema, async ({ input, dict }) => {
  const user = await getCurrentSessionUser();
  if (!user || (user.mfaRequired && !user.mfaVerified)) return jsonNoStore({ error: dict.errors.noAccess }, 401);
  if (!(await revokeOwnSessionById(user.id, input.sessionId))) return jsonNoStore({ error: dict.errors.noAccess }, 404);
  const response = jsonNoStore({ ok: true });
  if (input.sessionId === user.sessionId) clearSessionCookie(response);
  return response;
});
