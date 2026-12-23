import { z } from "zod";
import { clearSessionCookie, jsonNoStore } from "@/features/auth/cookies";
import { openRoute } from "@/features/auth/guard";
import { revokeAllOwnSessions } from "@/features/auth/repo";
import { getCurrentSessionUser } from "@/features/auth/service";

export const POST = openRoute(z.unknown(), async ({ dict }) => {
  const user = await getCurrentSessionUser();
  if (!user || (user.mfaRequired && !user.mfaVerified)) return jsonNoStore({ error: dict.errors.noAccess }, 401);
  await revokeAllOwnSessions(user.id);
  const response = jsonNoStore({ ok: true, nextPath: "/sign-in?signedOut=1" });
  clearSessionCookie(response);
  return response;
});
