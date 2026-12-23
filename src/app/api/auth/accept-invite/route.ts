import { NextResponse, type NextRequest } from "next/server";
import { assertSameOrigin, jsonNoStore, setLocaleCookie, setSessionCookie } from "@/features/auth/cookies";
import { resolveTrustedClientIp } from "@/features/auth/rules";
import { inviteAcceptSchema } from "@/features/auth/schemas";
import { acceptInvitation } from "@/features/auth/service";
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
    return jsonNoStore({ error: dict.common.genericError }, 400);
  }

  const parsed = inviteAcceptSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const message =
      firstIssue?.path[0] === "adultConfirmed"
        ? dict.auth.adultRequiredError
        : (firstIssue?.message ?? dict.common.genericError);
    return jsonNoStore({ error: message }, 400);
  }

  const clientIp = resolveTrustedClientIp({
    headers: request.headers,
    trustProxy: env.TRUST_PROXY,
    trustedProxyIpsCsv: env.TRUSTED_PROXY_IPS,
    trustedProxySecret: env.TRUSTED_PROXY_SECRET,
  });

  const result = await acceptInvitation({
    token: parsed.data.token,
    fullName: parsed.data.fullName,
    language: parsed.data.language,
    adultConfirmed: parsed.data.adultConfirmed,
    consentPhoneReminders: parsed.data.consentPhoneReminders,
    consentSpeechToText: parsed.data.consentSpeechToText,
    phone: parsed.data.phone,
    userAgent: request.headers.get("user-agent"),
    clientIp,
  });

  if (!result.ok) {
    if (result.reason === "adult_required") {
      return jsonNoStore({ error: dict.auth.adultRequiredError }, 400);
    }
    if (result.reason === "rate_limited") {
      return jsonNoStore({ error: dict.auth.tooManyAttemptsError }, 429);
    }
    return jsonNoStore({ error: dict.auth.invalidInviteBody }, 400);
  }

  const nextPath = result.user.mfaRequired ? "/mfa" : "/workspace";
  const response = jsonNoStore({ nextPath, role: result.user.role }, 201);
  setSessionCookie(response, result.rawToken);
  setLocaleCookie(response, result.user.language);
  return response;
}
