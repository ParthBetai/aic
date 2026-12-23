import { NextResponse, type NextRequest } from "next/server";
import { assertSameOrigin, clearSessionCookie, jsonNoStore } from "@/features/auth/cookies";
import { revokeOwnSessionById } from "@/features/auth/repo";
import { revokeSessionSchema } from "@/features/auth/schemas";
import { getCurrentSessionUser } from "@/features/auth/service";

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!assertSameOrigin(request)) {
    return jsonNoStore({ error: "Cross-origin request rejected." }, 403);
  }

  const user = await getCurrentSessionUser();
  if (!user || (user.mfaRequired && !user.mfaVerified)) {
    return jsonNoStore({ error: "Sign in required." }, 401);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ error: "Invalid request." }, 400);
  }

  const parsed = revokeSessionSchema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ error: parsed.error.issues[0]?.message ?? "Invalid session." }, 400);
  }

  const revoked = await revokeOwnSessionById(user.id, parsed.data.sessionId);
  if (!revoked) {
    return jsonNoStore({ error: "Session not found." }, 404);
  }

  const response = jsonNoStore({ ok: true }, 200);
  if (parsed.data.sessionId === user.sessionId) {
    clearSessionCookie(response);
  }
  return response;
}
