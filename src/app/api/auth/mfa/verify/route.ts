import { jsonNoStore, setSessionCookie } from "@/features/auth/cookies";
import { openRoute } from "@/features/auth/guard";
import { mfaVerifySchema } from "@/features/auth/schemas";
import { getCurrentSessionUser, verifyMfaForSession } from "@/features/auth/service";

export const POST = openRoute(mfaVerifySchema, async ({ input, dict, clientIp }) => {
  const user = await getCurrentSessionUser();
  if (!user) return jsonNoStore({ error: dict.common.noPermission }, 401);
  const result = await verifyMfaForSession({ user, code: input.code, clientIp });
  if (!result.ok) {
    return result.reason === "rate_limited"
      ? jsonNoStore({ error: dict.auth.tooManyAttemptsError }, 429)
      : jsonNoStore({ error: dict.auth.mfaInvalidError }, 401);
  }
  const response = jsonNoStore({
    nextPath: "/",
    ...(result.recoveryCodesShownOnce ? { recoveryCodes: result.recoveryCodesShownOnce } : {}),
  });
  setSessionCookie(response, result.rawToken);
  return response;
});
