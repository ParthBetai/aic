import { NextResponse, type NextRequest } from "next/server";
import { LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";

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

  const response = NextResponse.redirect(new URL(returnTo, request.url), { status: 303 });
  response.cookies.set({
    name: LOCALE_COOKIE_NAME,
    value: locale,
    httpOnly: false,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
