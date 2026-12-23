import { z } from "zod";
import { userRoute } from "@/features/auth/guard";
import { readPulse } from "@/features/auth/pulse";

export const POST = userRoute(
  z.object({ sessionId: z.uuid().nullable() }),
  async ({ client, input }) => ({ pulse: await readPulse(client, input.sessionId) }),
  { keepSessionAlive: false }
);
