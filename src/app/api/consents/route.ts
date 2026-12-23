import { z } from "zod";
import { userRoute } from "@/features/auth/guard";

/** Each answer is a new row, so what was agreed, when, and to which notice stays on record. */
export const POST = userRoute(
  z.object({ purpose: z.enum(["phone_reminders", "speech_to_text"]), agreed: z.boolean() }),
  async ({ user, input, client, dict }) => {
    await client.query(
      `INSERT INTO consents (person_id, purpose, notice_version, choice)
       SELECT $1, $2, COALESCE((SELECT version FROM notices ORDER BY published_at DESC LIMIT 1), '1.0-draft'), $3`,
      [user.id, input.purpose, input.agreed ? "granted" : "withdrawn"]
    );
    return { message: dict.page.changesSaved };
  }
);
