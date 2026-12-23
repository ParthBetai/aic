import { redirect } from "next/navigation";
import { STAFF } from "@/features/auth/guard";
import { getCurrentSessionUser } from "@/features/auth/service";

export const dynamic = "force-dynamic";

export default async function HomePage(): Promise<never> {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/sign-in");
  }
  if (user.mfaRequired && !user.mfaVerified) redirect("/mfa");
  redirect(STAFF.includes(user.role) ? "/today" : "/home");
}
