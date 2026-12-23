import { z } from "zod";
import { userRoute } from "@/features/auth/guard";
import { exportPerson } from "@/features/privacy/export";

export const POST = userRoute(z.object({}), ({ user, client }) => exportPerson(client, user.id, user.id));
