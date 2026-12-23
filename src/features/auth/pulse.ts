import { queryOne, withUserDb } from "@/lib/db";

/** A fingerprint of what this person can see now. An open page reloads itself when it changes. */
export function readPulse(userId: string, sessionId: string | null): Promise<string> {
  return withUserDb(userId, async (client) => {
    const row = await queryOne<{ pulse: string }>(
      client,
      `SELECT md5(concat_ws('|',
         (SELECT string_agg(id::text, ',' ORDER BY id) FROM startups),
         (SELECT string_agg(id::text || kind || status, ',' ORDER BY id) FROM mentor_assignments),
         (SELECT updated_at::text FROM sessions WHERE id = $1),
         (SELECT version FROM session_notes WHERE session_id = $1),
         (SELECT string_agg(id::text || updated_at::text, ',' ORDER BY id) FROM next_actions WHERE session_id = $1)
       )) AS pulse`,
      [sessionId]
    );
    return row?.pulse ?? "";
  });
}
