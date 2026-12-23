import { jsonNoStore } from "@/features/auth/cookies";
import { openRoute } from "@/features/auth/guard";
import { otpRequestSchema } from "@/features/auth/schemas";
import { requestSignInOtp } from "@/features/auth/service";

export const POST = openRoute(otpRequestSchema, async ({ input, dict, clientIp }) => {
  const result = await requestSignInOtp(input.email, clientIp);
  if (!result.ok) return jsonNoStore({ error: dict.auth.tooManyAttemptsError }, 429);
  return jsonNoStore({ message: dict.auth.codeSentNeutral });
});
