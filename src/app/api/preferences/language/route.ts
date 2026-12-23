import { NextResponse, type NextRequest } from "next/server";
import { setLocaleCookie } from "@/features/auth/cookies";
import { resolveLocale } from "@/i18n";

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

  // Relative on purpose: request.url can carry an internal host, which form-action 'self' then blocks.
  const response = new NextResponse(null, {
    status: 303,
    headers: { Location: returnTo, "Cache-Control": "no-store" },
  });
  setLocaleCookie(response, locale);
  return response;
}
