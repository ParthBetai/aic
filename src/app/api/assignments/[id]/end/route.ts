import { AppError, userRoute, Warnings } from "@/features/auth/guard";
import { endAssignmentSchema } from "@/features/mentoring/schemas";
import { fill } from "@/i18n/fill";
import { queryOne } from "@/lib/db";

export const POST = userRoute(endAssignmentSchema, async ({ user, input, id, client, dict }) => {
  if (user.role !== "admin") throw new AppError("noAccess", undefined, 403);
  const planned = await queryOne<{ n: number }>(
    client,
    `SELECT count(*)::int AS n FROM session_facts WHERE assignment_id = $1 AND outcome = 'to_come'`,
    [id]
  );
  if (planned && planned.n > 0 && !input.confirmed) {
    throw new Warnings([fill(dict.mentors.endWarning, { n: planned.n })]);
  }
  const result = await client.query(
    `UPDATE mentor_assignments SET status = 'ended' WHERE id = $1 AND status = 'active'`,
    [id]
  );
  if (result.rowCount === 0) throw new AppError("noAccess", undefined, 403);
  return { message: dict.page.changesSaved };
});
