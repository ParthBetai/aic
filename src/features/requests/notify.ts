import type { UserRole } from "@/features/auth/types";
import { withAuthDb } from "@/lib/db";
import { sendLinks, type EmailKind } from "@/lib/email";

export async function notifyRequest(requestId: string, role: UserRole, kind: EmailKind, path: string): Promise<void> {
  const people = await withAuthDb(async (client) => {
    const result = await client.query<{ email: string; language: string }>(
      `SELECT email, language FROM request_recipients($1) WHERE role = $2`,
      [requestId, role]
    );
    return result.rows;
  });
  await sendLinks(people, kind, path);
}
