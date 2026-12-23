import type { Dictionary } from "@/i18n/en";
import { getDictionary, resolveLocale } from "@/i18n";
import { withAuthDb } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { getServerEnv } from "@/lib/env";

type EmailKind = "scheduled" | "moved" | "cancelled" | "shared" | "noteDue";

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
  const link = `${getServerEnv().APP_ORIGIN}/sessions/${sessionId}`;
  const results = await Promise.allSettled(
    people.map((person) => {
      const text: Dictionary["emails"] = getDictionary(resolveLocale(person.language)).emails;
      return sendEmail({
        to: person.email,
        subject: text[`${kind}Subject`],
        text: `${text[`${kind}Body`]}\n\n${link}`,
      });
    })
  );
  if (results.some((result) => result.status === "rejected")) throw new Error("An email did not go out");
}
