import { withAuthDb } from "@/lib/db";
import { sendLinks, type EmailKind } from "@/lib/email";

/** Everyone in the session except the person who acted, or only one of them, gets a link with no details. */
export async function notifySession(
  sessionId: string,
  actorId: string,
  kind: EmailKind,
  onlyTo?: string
): Promise<void> {
  const people = await withAuthDb(async (client) => {
    const result = await client.query<{ person_id: string; email: string; language: string }>(
      `SELECT person_id, email, language FROM session_recipients($1)`,
      [sessionId]
    );
    return result.rows.filter((person) => person.person_id !== actorId && (!onlyTo || person.person_id === onlyTo));
  });
  await sendLinks(people, kind, `/sessions/${sessionId}`);
}
