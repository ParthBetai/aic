import { NextResponse, type NextRequest } from "next/server";
import { assertSameOrigin, jsonNoStore, setLocaleCookie, setSessionCookie } from "@/features/auth/cookies";
import { resolveTrustedClientIp } from "@/features/auth/rules";
import { otpVerifySchema } from "@/features/auth/schemas";
import { verifySignInOtp } from "@/features/auth/service";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";
import { getServerEnv } from "@/lib/env";

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!assertSameOrigin(request)) {
    return jsonNoStore({ error: "Cross-origin request rejected." }, 403);
  }

  const env = getServerEnv();
  const locale = resolveLocale(request.cookies.get(LOCALE_COOKIE_NAME)?.value);
  const dict = getDictionary(locale);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ error: dict.auth.invalidCodeError }, 400);
  }

  const parsed = otpVerifySchema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ error: parsed.error.issues[0]?.message ?? dict.auth.invalidCodeError }, 400);
  }

  const clientIp = resolveTrustedClientIp({
    headers: request.headers,
    trustProxy: env.TRUST_PROXY,
    trustedProxyIpsCsv: env.TRUSTED_PROXY_IPS,
    trustedProxySecret: env.TRUSTED_PROXY_SECRET,
  });

  const result = await verifySignInOtp({
    email: parsed.data.email,
    code: parsed.data.code,
    userAgent: request.headers.get("user-agent"),
    clientIp,
  });

  if (!result.ok) {
    if (result.reason === "rate_limited") {
      return jsonNoStore({ error: dict.auth.tooManyAttemptsError }, 429);
    }
    return jsonNoStore({ error: dict.auth.invalidCodeError }, 401);
  }

  const nextPath = result.user.mfaRequired ? "/mfa" : "/workspace";
  const response = jsonNoStore({ nextPath, role: result.user.role }, 200);
  setSessionCookie(response, result.rawToken);
  setLocaleCookie(response, resolveLocale(request.cookies.get(LOCALE_COOKIE_NAME)?.value ?? result.user.language));
  return response;
}
