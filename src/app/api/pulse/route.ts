import { z } from "zod";
import { userRoute } from "@/features/auth/guard";
import { readPulse } from "@/features/auth/pulse";

export const POST = userRoute(
  z.object({ sessionId: z.uuid().nullable() }),
  async ({ user, input }) => ({ pulse: await readPulse(user.id, input.sessionId) }),
  { keepSessionAlive: false }
);
