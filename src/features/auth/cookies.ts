import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { getServerEnv } from "@/lib/env";
import { isSameOriginRequest } from "@/features/auth/rules";
import { APP_CONFIG, type AppLocale } from "@/config/app";
import { LOCALE_COOKIE_NAME } from "@/i18n";

export const SESSION_COOKIE_NAME =
  process.env.NODE_ENV === "production" ? "__Host-aic_session" : "aic_session";

export async function readSessionCookie(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE_NAME)?.value ?? null;
}

export function setSessionCookie(response: NextResponse, rawToken: string): void {
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: rawToken,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    // The server ends an unused session. A 12-hour cookie would sign people out in the middle of their work.
    maxAge: APP_CONFIG.sessionMaxDays * 24 * 60 * 60,
  });
}

export function setLocaleCookie(response: NextResponse, locale: AppLocale): void {
  response.cookies.set({
    name: LOCALE_COOKIE_NAME,
    value: locale,
    httpOnly: false,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export function assertSameOrigin(request: NextRequest): boolean {
  const env = getServerEnv();
  return isSameOriginRequest(request.headers.get("origin"), env.APP_ORIGIN);
}

export function jsonNoStore(body: unknown, status = 200): NextResponse {
  const response = NextResponse.json(body, { status });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
