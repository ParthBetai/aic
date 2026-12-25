import { z } from "zod";
import { AppError, userRoute, Warnings } from "@/features/auth/guard";
import { fill } from "@/i18n/fill";
import { queryOne } from "@/lib/db";

/** Makes a person who already has an account a founder of a startup, or ends that. */
export const POST = userRoute(
  z.object({ startupId: z.uuid({ error: "required" }), isFounder: z.boolean(), confirmed: z.boolean() }),
  async ({ user, input, id, client, dict }) => {
    if (user.role !== "admin") throw new AppError("noAccess", undefined, 403);
    const startup = await queryOne<{ name: string }>(client, `SELECT name FROM startups WHERE id = $1`, [input.startupId]);
    if (!startup) throw new AppError("noAccess", undefined, 404);
    if (input.isFounder) {
      const added = await client.query(
        `INSERT INTO startup_members (startup_id, founder_id)
         SELECT $1, id FROM profiles WHERE id = $2 AND role = 'founder' AND status = 'active'`,
        [input.startupId, id]
      );
      if (!added.rowCount) throw new AppError("noAccess", undefined, 403);
    } else {
      if (!input.confirmed) throw new Warnings([fill(dict.people.warnRemove, { startup: startup.name })]);
      await client.query(`DELETE FROM startup_members WHERE startup_id = $1 AND founder_id = $2`, [input.startupId, id]);
    }
    return { message: dict.page.changesSaved };
  }
);
