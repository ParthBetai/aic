import { redirect } from "next/navigation";
import { getCurrentSessionUser } from "@/features/auth/service";

export const dynamic = "force-dynamic";

export default async function HomePage(): Promise<never> {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/sign-in");
  }
  redirect(user.mfaRequired && !user.mfaVerified ? "/mfa" : "/workspace");
}
