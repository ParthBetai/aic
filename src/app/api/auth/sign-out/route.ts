import { z } from "zod";
import { clearSessionCookie, jsonNoStore, readSessionCookie } from "@/features/auth/cookies";
import { openRoute } from "@/features/auth/guard";
import { revokeCurrentSession } from "@/features/auth/service";

export const POST = openRoute(z.unknown(), async () => {
  const rawToken = await readSessionCookie();
  if (rawToken) await revokeCurrentSession(rawToken);
  const response = jsonNoStore({ ok: true, nextPath: "/sign-in?signedOut=1" });
  clearSessionCookie(response);
  return response;
});
