import { z } from "zod";
import { AppError, STAFF, userRoute } from "@/features/auth/guard";
import { isMonth } from "@/features/reports/counts";
import { noteScope } from "@/features/reports/notes";

/** Saving an empty note takes it off the report. */
export const POST = userRoute(
  z.object({ month: z.string().refine(isMonth), body: z.string().trim().max(5000, { error: "tooLong" }) }),
  async ({ user, input, client, dict }) => {
    if (!STAFF.includes(user.role)) throw new AppError("noAccess", undefined, 403);
    await client.query(
      `INSERT INTO report_notes (month, scope, body, author_id) VALUES (($1 || '-01')::date, $2, $3, $4)
       ON CONFLICT (month, scope) DO UPDATE SET body = EXCLUDED.body, author_id = EXCLUDED.author_id`,
      [input.month, noteScope(user), input.body, user.id]
    );
    return { message: dict.page.changesSaved };
  }
);
