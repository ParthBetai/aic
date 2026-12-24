import { jsonNoStore } from "@/features/auth/cookies";
import { openRoute } from "@/features/auth/guard";
import { inviteCreateSchema } from "@/features/auth/schemas";
import { createInvitation, getCurrentSessionUser } from "@/features/auth/service";
import { normalizeEmail } from "@/lib/crypto";
import { queryOne, withUserDb } from "@/lib/db";

export const POST = openRoute(inviteCreateSchema, async ({ input, dict }) => {
  const user = await getCurrentSessionUser();
  if (!user || user.role !== "admin" || !user.mfaVerified) return jsonNoStore({ error: dict.errors.noAccess }, 403);
  const check = await withUserDb(user.id, (client) =>
    queryOne<{ ok: boolean; account: string | null; hasNotice: boolean }>(
      client,
      `SELECT take_attempt('invite', 50, INTERVAL '1 hour') AS ok,
              (SELECT p.status FROM contact_emails ce JOIN profiles p ON p.id = ce.person_id WHERE ce.email_normalized = $1) AS account,
              EXISTS (SELECT 1 FROM notices) AS "hasNotice"`,
      [normalizeEmail(input.email)]
    )
  );
  if (!check?.ok) return jsonNoStore({ error: dict.errors.tooManyAttempts }, 429);
  if (check.account) {
    return jsonNoStore({ error: check.account === "closed" ? dict.errors.closedEmail : dict.errors.hasAccount, field: "email" }, 409);
  }
  if (!check.hasNotice) return jsonNoStore({ error: dict.errors.noticeFirst }, 409);
  const created = await createInvitation({ adminUserId: user.id, ...input });
  if (!created) return jsonNoStore({ error: dict.auth.inviteFailed }, 502);
  return jsonNoStore({ id: created.id, message: dict.auth.inviteSent }, 201);
});
