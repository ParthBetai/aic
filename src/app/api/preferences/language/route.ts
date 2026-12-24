import { NextResponse, type NextRequest } from "next/server";
import { setLocaleCookie } from "@/features/auth/cookies";
import { getCurrentSessionUser } from "@/features/auth/service";
import { resolveLocale } from "@/i18n";
import { withUserDb } from "@/lib/db";

function sanitizeReturnPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return "/";
  }
  return raw;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const formData = await request.formData();
  const langValue = formData.get("lang");
  const returnToValue = formData.get("returnTo");
  const locale = resolveLocale(typeof langValue === "string" ? langValue : null);
  const returnTo = sanitizeReturnPath(typeof returnToValue === "string" ? returnToValue : "/");

  // Emails are written in the language of the account, so it follows the switch.
  const user = await getCurrentSessionUser(undefined, false);
  if (user && user.language !== locale && (!user.mfaRequired || user.mfaVerified)) {
    await withUserDb(user.id, (client) => client.query(`UPDATE profiles SET language = $2 WHERE id = $1`, [user.id, locale]));
  }

  // Relative on purpose: request.url can carry an internal host, which form-action 'self' then blocks.
  const response = new NextResponse(null, {
    status: 303,
    headers: { Location: returnTo, "Cache-Control": "no-store" },
  });
  setLocaleCookie(response, locale);
  return response;
}
