import { NextResponse, type NextRequest } from "next/server";
import { assertSameOrigin, jsonNoStore } from "@/features/auth/cookies";
import { resolveTrustedClientIp } from "@/features/auth/rules";
import { mfaVerifySchema } from "@/features/auth/schemas";
import { getCurrentSessionUser, verifyMfaForSession } from "@/features/auth/service";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";
import { getServerEnv } from "@/lib/env";

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!assertSameOrigin(request)) {
    return jsonNoStore({ error: "Cross-origin request rejected." }, 403);
  }

  const env = getServerEnv();
  const locale = resolveLocale(request.cookies.get(LOCALE_COOKIE_NAME)?.value);
  const dict = getDictionary(locale);

  const user = await getCurrentSessionUser();
  if (!user) {
    return jsonNoStore({ error: dict.common.noPermission }, 401);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ error: dict.auth.mfaInvalidError }, 400);
  }

  const parsed = mfaVerifySchema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ error: parsed.error.issues[0]?.message ?? dict.auth.mfaInvalidError }, 400);
  }

  const clientIp = resolveTrustedClientIp({
    headers: request.headers,
    trustProxy: env.TRUST_PROXY,
    trustedProxyIpsCsv: env.TRUSTED_PROXY_IPS,
    trustedProxySecret: env.TRUSTED_PROXY_SECRET,
  });

  const result = await verifyMfaForSession({ user, code: parsed.data.code, clientIp });
  if (!result.ok) {
    if (result.reason === "rate_limited") {
      return jsonNoStore({ error: dict.auth.tooManyAttemptsError }, 429);
    }
    return jsonNoStore({ error: dict.auth.mfaInvalidError }, 401);
  }

  return jsonNoStore(
    {
      nextPath: "/workspace",
      ...(result.recoveryCodesShownOnce
        ? { recoveryCodes: result.recoveryCodesShownOnce }
        : {}),
    },
    200
  );
}
