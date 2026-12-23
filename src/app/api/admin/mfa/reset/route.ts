import { NextResponse, type NextRequest } from "next/server";
import { assertSameOrigin, jsonNoStore } from "@/features/auth/cookies";
import { mfaResetSchema } from "@/features/auth/schemas";
import { getCurrentSessionUser, resetUserMfa } from "@/features/auth/service";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!assertSameOrigin(request)) {
    return jsonNoStore({ error: "Cross-origin request rejected." }, 403);
  }

  const locale = resolveLocale(request.cookies.get(LOCALE_COOKIE_NAME)?.value);
  const dict = getDictionary(locale);

  const user = await getCurrentSessionUser();
  if (!user || user.role !== "admin" || !user.mfaVerified) {
    return jsonNoStore({ error: dict.common.noPermission }, 403);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ error: dict.auth.mfaResetFailed }, 400);
  }

  const parsed = mfaResetSchema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ error: dict.auth.mfaResetFailed }, 400);
  }

  const result = await resetUserMfa({
    adminUser: user,
    targetPersonId: parsed.data.personId,
  });

  if (!result.ok) {
    return jsonNoStore({ error: dict.auth.mfaResetFailed }, result.reason === "forbidden" ? 403 : 404);
  }

  return jsonNoStore({ ok: true, sessionsRevoked: result.sessionsRevoked }, 200);
}
