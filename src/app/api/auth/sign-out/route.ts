import { NextResponse, type NextRequest } from "next/server";
import {
  assertSameOrigin,
  clearSessionCookie,
  jsonNoStore,
  readSessionCookie,
} from "@/features/auth/cookies";
import { revokeCurrentSession } from "@/features/auth/service";

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!assertSameOrigin(request)) {
    return jsonNoStore({ error: "Cross-origin request rejected." }, 403);
  }

  const rawToken = await readSessionCookie();
  if (rawToken) {
    await revokeCurrentSession(rawToken);
  }

  const response = jsonNoStore({ ok: true, nextPath: "/sign-in?signedOut=1" }, 200);
  clearSessionCookie(response);
  return response;
}
