import { NextResponse, type NextRequest } from "next/server";
import { assertSameOrigin, clearSessionCookie, jsonNoStore } from "@/features/auth/cookies";
import { revokeAllOwnSessions } from "@/features/auth/repo";
import { getCurrentSessionUser } from "@/features/auth/service";

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!assertSameOrigin(request)) {
    return jsonNoStore({ error: "Cross-origin request rejected." }, 403);
  }

  const user = await getCurrentSessionUser();
  if (!user || (user.mfaRequired && !user.mfaVerified)) {
    return jsonNoStore({ error: "Sign in required." }, 401);
  }

  await revokeAllOwnSessions(user.id);
  const response = jsonNoStore({ ok: true, nextPath: "/sign-in?signedOut=1" }, 200);
  clearSessionCookie(response);
  return response;
}
