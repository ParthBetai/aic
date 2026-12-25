import type { PoolClient } from "pg";
import { AppError } from "@/features/auth/guard";
import type { SessionUser } from "@/features/auth/types";
import { listParticipants } from "@/features/sessions/repo";
import type { NoteAnswer, NotePayload } from "@/features/sessions/schemas";
import { queryOne } from "@/lib/db";
import { istMoment } from "@/lib/validation";

interface NoteRow {
  body: string;
  version: number;
  nothing: boolean;
}

/**
 * Saves notes and, on finish, the outcome and next actions, in one transaction.
 * The same payload can arrive any number of times and changes nothing after the first.
 */
export async function saveNotes(
  client: PoolClient,
  user: SessionUser,
  sessionId: string,
  input: NotePayload
): Promise<{ answer: NoteAnswer; justShared: boolean }> {
  if (user.role === "founder") throw new AppError("noAccess", undefined, 403);
  // The lock makes two people saving at once take turns.
  const session = await queryOne<{ status: string; assignment_id: string }>(
    client,
    `SELECT status, assignment_id FROM sessions WHERE id = $1 FOR UPDATE`,
    [sessionId]
  );
  if (!session || session.status === "cancelled") throw new AppError("noAccess", undefined, 403);

  const current = await queryOne<NoteRow>(
    client,
    `SELECT body, version, nothing_to_follow_up AS nothing FROM session_notes WHERE session_id = $1`,
    [sessionId]
  );
  const actionsBefore = await countActions(client, sessionId);
  const isShared = (status: string, body: string, actions: number, nothing: boolean) =>
    status === "held" && body.trim() !== "" && (actions > 0 || nothing);
  const sharedBefore = isShared(session.status, current?.body ?? "", actionsBefore, current?.nothing ?? false);

  let version = current?.version ?? 0;
  if ((current?.body ?? "") !== input.body) {
    if (version !== input.baseVersion) {
      await client.query(
        `INSERT INTO session_note_conflicts (session_id, body, language, author_id, base_version)
         SELECT $1, $2, $3, $4, $5
         WHERE NOT EXISTS (
           SELECT 1 FROM session_note_conflicts
           WHERE session_id = $1 AND author_id = $4 AND body = $2 AND resolved_at IS NULL)`,
        [sessionId, input.body, user.language, user.id, Math.max(1, input.baseVersion)]
      );
      return { answer: { conflict: { body: current?.body ?? "", version } }, justShared: false };
    }
    version += 1;
    await client.query(
      // The mentor stays the author, because they may read their own notes for 30 days after the work ends.
      `INSERT INTO session_notes (session_id, body, language, author_id, version) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (session_id) DO UPDATE SET body = EXCLUDED.body, version = EXCLUDED.version,
         author_id = CASE WHEN $6 THEN EXCLUDED.author_id ELSE session_notes.author_id END`,
      [sessionId, input.body, user.language, user.id, version, user.role === "mentor"]
    );
  }
  await client.query(
    `UPDATE session_note_conflicts SET resolved_at = now()
     WHERE session_id = $1 AND author_id = $2 AND resolved_at IS NULL`,
    [sessionId, user.id]
  );

  // The same answer can come again after the portfolio manager has corrected it. Then the correction stands.
  const record = `UPDATE sessions SET status = $2 WHERE id = $1 AND status = COALESCE($3, status)`;
  if (input.finish === "missed") {
    await client.query(record, [sessionId, "missed", input.from ?? null]);
  }
  if (input.finish === "moved") {
    if (session.status !== "planned") throw new AppError("session_not_planned");
    if (!input.suggested) throw new AppError("badDate", "date");
    // Sent again after AIC confirmed it, the same suggestion has nothing left to ask.
    await client.query(`UPDATE sessions SET suggested_starts_at = $2 WHERE id = $1 AND starts_at <> $2`, [
      sessionId,
      istMoment(input.suggested.date, input.suggested.time),
    ]);
  }
  if (input.finish !== "held") return { answer: { version }, justShared: false };

  if (input.body.trim() === "") throw new AppError("notesNeeded", "body");
  const people = new Set((await listParticipants(client, session.assignment_id)).map((p) => p.id));
  for (const line of input.lines) {
    if (!people.has(line.ownerId)) throw new AppError("checkField", "ownerId");
    await client.query(
      `INSERT INTO next_actions (id, session_id, action, owner_id, due_on) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO NOTHING`,
      [line.id, sessionId, line.action, line.ownerId, line.dueOn]
    );
  }
  const actions = await countActions(client, sessionId);
  const nothing = actions === 0 && (input.nothing || (current?.nothing ?? false));
  if (actions === 0 && !nothing) throw new AppError("actionNeeded");
  await client.query(`UPDATE session_notes SET nothing_to_follow_up = $2 WHERE session_id = $1`, [sessionId, nothing]);
  const recorded = await client.query(record, [sessionId, "held", input.from ?? null]);
  const isHeld = Boolean(recorded.rowCount) || session.status === "held";
  return { answer: { version }, justShared: isHeld && !sharedBefore };
}

async function countActions(client: PoolClient, sessionId: string): Promise<number> {
  const row = await queryOne<{ n: number }>(
    client,
    `SELECT count(*)::int AS n FROM next_actions WHERE session_id = $1`,
    [sessionId]
  );
  return row?.n ?? 0;
}
