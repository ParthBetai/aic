import { AppError, userRoute } from "@/features/auth/guard";
import { listParticipants } from "@/features/sessions/repo";
import { actionDetailsSchema } from "@/features/sessions/schemas";
import { queryOne } from "@/lib/db";

/** Puts right what was written down wrongly. Founders may only mark their own as done, and the database holds them to it. */
export const POST = userRoute(actionDetailsSchema, async ({ input, id, client, dict }) => {
  const session = await queryOne<{ assignmentId: string }>(
    client,
    `SELECT s.assignment_id AS "assignmentId" FROM next_actions a JOIN sessions s ON s.id = a.session_id WHERE a.id = $1`,
    [id]
  );
  if (!session) throw new AppError("noAccess", undefined, 403);
  const people = await listParticipants(client, session.assignmentId);
  if (!people.some((person) => person.id === input.ownerId)) throw new AppError("checkField", "ownerId");
  const saved = await client.query(`UPDATE next_actions SET action = $2, owner_id = $3, due_on = $4 WHERE id = $1`, [
    id,
    input.action,
    input.ownerId,
    input.dueOn,
  ]);
  if (!saved.rowCount) throw new AppError("noAccess", undefined, 403);
  return { message: dict.page.changesSaved };
});
