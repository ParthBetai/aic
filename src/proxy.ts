import { NextResponse, type NextRequest } from "next/server";
import { BASE_SECURITY_HEADERS, buildContentSecurityPolicy } from "@/lib/security-headers";

function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

export function proxy(request: NextRequest): NextResponse {
  const isProduction = process.env.NODE_ENV === "production";
  const pathname = request.nextUrl.pathname;

  if (isProduction && (pathname === "/dev" || pathname.startsWith("/dev/"))) {
    return new NextResponse("Not found", { status: 404 });
  }

  const nonce = createNonce();
  const csp = buildContentSecurityPolicy(nonce, !isProduction);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  // A page cannot see its own address. Signing in needs it to come back.
  requestHeaders.set("x-page", pathname + request.nextUrl.search);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  response.headers.set("Content-Security-Policy", csp);
  for (const [key, value] of BASE_SECURITY_HEADERS) {
    response.headers.set(key, value);
  }
  if (isProduction) {
    response.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
