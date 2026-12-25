import { after } from "next/server";
import { jsonNoStore } from "@/features/auth/cookies";
import { openRoute } from "@/features/auth/guard";
import { otpRequestSchema } from "@/features/auth/schemas";
import { requestSignInOtp } from "@/features/auth/service";

export const POST = openRoute(otpRequestSchema, async ({ input, dict, clientIp }) => {
  const result = await requestSignInOtp(input.email, clientIp, (send) =>
    after(() =>
      // The code of the fault only: a mail server can put the address in its message.
      send().catch((err: { code?: string }) => console.error("A sign-in code did not go out", { code: err.code ?? "unknown" }))
    )
  );
  if (!result.ok) return jsonNoStore({ error: dict.auth.tooManyAttemptsError }, 429);
  return jsonNoStore({ message: dict.auth.codeSentNeutral });
});
