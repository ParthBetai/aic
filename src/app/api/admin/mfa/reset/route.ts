import { jsonNoStore } from "@/features/auth/cookies";
import { openRoute } from "@/features/auth/guard";
import { mfaResetSchema } from "@/features/auth/schemas";
import { getCurrentSessionUser, resetUserMfa } from "@/features/auth/service";

export const POST = openRoute(mfaResetSchema, async ({ input, dict }) => {
  const user = await getCurrentSessionUser();
  if (!user || user.role !== "admin" || !user.mfaVerified) return jsonNoStore({ error: dict.errors.noAccess }, 403);
  const result = await resetUserMfa({ adminUser: user, targetPersonId: input.personId });
  if (!result.ok) return jsonNoStore({ error: dict.auth.mfaResetFailed }, result.reason === "forbidden" ? 403 : 404);
  return jsonNoStore({ message: dict.auth.mfaResetDone, sessionsRevoked: result.sessionsRevoked });
});
