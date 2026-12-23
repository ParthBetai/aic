import { z } from "zod";
import { AppError, STAFF, userRoute } from "@/features/auth/guard";
import { writeAuditEvent } from "@/features/auth/repo";
import { queryOne } from "@/lib/db";

/** The browser makes the PDF from the page. This only records that someone took a copy. */
export const POST = userRoute(z.object({}), async ({ user, client }) => {
  if (!STAFF.includes(user.role)) throw new AppError("noAccess", undefined, 403);
  const attempt = await queryOne<{ ok: boolean }>(client, `SELECT take_attempt('export', 20, INTERVAL '1 hour') AS ok`, []);
  if (!attempt?.ok) throw new AppError("tooManyAttempts", undefined, 429);
  await writeAuditEvent(client, { actorId: user.id, action: "report_exported", recordType: "report" });
  return {};
});
