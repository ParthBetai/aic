import { jsonNoStore, setLocaleCookie, setSessionCookie } from "@/features/auth/cookies";
import { openRoute } from "@/features/auth/guard";
import { otpVerifySchema } from "@/features/auth/schemas";
import { verifySignInOtp } from "@/features/auth/service";
import { LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";

export const POST = openRoute(otpVerifySchema, async ({ request, input, dict, clientIp }) => {
  const result = await verifySignInOtp({ ...input, userAgent: request.headers.get("user-agent"), clientIp });
  if (!result.ok) {
    return result.reason === "rate_limited"
      ? jsonNoStore({ error: dict.auth.tooManyAttemptsError }, 429)
      : jsonNoStore({ error: dict.auth.invalidCodeError }, 401);
  }
  const response = jsonNoStore({ nextPath: result.user.mfaRequired ? "/mfa" : "/", role: result.user.role });
  setSessionCookie(response, result.rawToken);
  setLocaleCookie(response, resolveLocale(request.cookies.get(LOCALE_COOKIE_NAME)?.value ?? result.user.language));
  return response;
});
