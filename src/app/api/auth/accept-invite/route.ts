import { jsonNoStore, setLocaleCookie, setSessionCookie } from "@/features/auth/cookies";
import { openRoute } from "@/features/auth/guard";
import { inviteAcceptSchema } from "@/features/auth/schemas";
import { acceptInvitation } from "@/features/auth/service";

export const POST = openRoute(inviteAcceptSchema, async ({ request, input, dict, clientIp }) => {
  const result = await acceptInvitation({ ...input, userAgent: request.headers.get("user-agent"), clientIp });
  if (!result.ok) {
    if (result.reason === "adult_required") return jsonNoStore({ error: dict.auth.adultRequiredError }, 400);
    if (result.reason === "rate_limited") return jsonNoStore({ error: dict.auth.tooManyAttemptsError }, 429);
    return jsonNoStore({ error: dict.auth.invalidInviteBody }, 400);
  }
  const response = jsonNoStore({ nextPath: result.user.mfaRequired ? "/mfa" : "/", role: result.user.role }, 201);
  setSessionCookie(response, result.rawToken);
  setLocaleCookie(response, result.user.language);
  return response;
});
