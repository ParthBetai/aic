import { NextResponse, type NextRequest } from "next/server";
import { assertSameOrigin, jsonNoStore } from "@/features/auth/cookies";
import { inviteCreateSchema } from "@/features/auth/schemas";
import { createInvitation, getCurrentSessionUser } from "@/features/auth/service";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";
import { queryOne, withUserDb } from "@/lib/db";

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!assertSameOrigin(request)) {
    return jsonNoStore({ error: "Cross-origin request rejected." }, 403);
  }

  const user = await getCurrentSessionUser();
  if (!user || user.role !== "admin" || !user.mfaVerified) {
    return jsonNoStore({ error: "Only an admin can send invitations." }, 403);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ error: "Invalid request." }, 400);
  }

  const parsed = inviteCreateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ error: parsed.error.issues[0]?.message ?? "Invalid invitation details." }, 400);
  }

  const attempt = await withUserDb(user.id, (client) =>
    queryOne<{ ok: boolean }>(client, `SELECT take_attempt('invite', 50, INTERVAL '1 hour') AS ok`, [])
  );
  if (!attempt?.ok) {
    const dict = getDictionary(resolveLocale(request.cookies.get(LOCALE_COOKIE_NAME)?.value));
    return jsonNoStore({ error: dict.errors.tooManyAttempts }, 429);
  }

  const created = await createInvitation({
    adminUserId: user.id,
    email: parsed.data.email,
    role: parsed.data.role,
    startupId: parsed.data.startupId,
  });

  return jsonNoStore({ id: created.id, sent: true }, 201);
}
