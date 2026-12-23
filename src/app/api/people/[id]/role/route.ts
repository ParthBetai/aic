import { z } from "zod";
import { AppError, userRoute, Warnings } from "@/features/auth/guard";
import { userRoleSchema } from "@/features/auth/schemas";
import { getCurrentWork, getPerson, releaseWork } from "@/features/people/repo";
import { workWarnings } from "@/features/people/warnings";

/** The database ends the person's sessions the moment the role changes. */
export const POST = userRoute(
  z.object({ role: userRoleSchema, confirmed: z.boolean() }),
  async ({ user, input, id, client, dict }) => {
    if (user.role !== "admin") throw new AppError("noAccess", undefined, 403);
    if (id === user.id) throw new AppError("ownAccount", "role");
    const person = await getPerson(client, id);
    if (!person || person.status !== "active") throw new AppError("noAccess", undefined, 404);
    if (person.role === input.role) return { message: dict.page.changesSaved };
    const warnings = workWarnings(await getCurrentWork(client, id), dict);
    if (!input.confirmed && warnings.length > 0) throw new Warnings(warnings);
    await releaseWork(client, id);
    await client.query(`DELETE FROM startup_members WHERE founder_id = $1`, [id]);
    await client.query(`UPDATE profiles SET role = $2 WHERE id = $1`, [id, input.role]);
    return { message: dict.people.roleChanged };
  }
);
