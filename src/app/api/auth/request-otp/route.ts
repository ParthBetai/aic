import { NextResponse, type NextRequest } from "next/server";
import { assertSameOrigin, jsonNoStore } from "@/features/auth/cookies";
import { otpRequestSchema } from "@/features/auth/schemas";
import { requestSignInOtp } from "@/features/auth/service";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!assertSameOrigin(request)) {
    return jsonNoStore({ error: "Cross-origin request rejected." }, 403);
  }

  const locale = resolveLocale(request.cookies.get(LOCALE_COOKIE_NAME)?.value);
  const dict = getDictionary(locale);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ error: dict.auth.emailHint }, 400);
  }

  const parsed = otpRequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ error: parsed.error.issues[0]?.message ?? dict.auth.emailHint }, 400);
  }

  const result = await requestSignInOtp(parsed.data.email);
  if (!result.ok) {
    return jsonNoStore({ error: dict.auth.tooManyAttemptsError }, 429);
  }

  // Always return the exact same neutral message whether or not the email exists.
  return jsonNoStore({ message: dict.auth.codeSentNeutral }, 200);
}
