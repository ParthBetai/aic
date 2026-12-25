import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/ui/AppHeader";
import { Panel } from "@/components/ui/Panel";
import { MfaForm } from "@/components/auth/MfaForm";
import { safeReturnPath, viaSignIn } from "@/features/auth/rules";
import { beginMfaEnrollment, getCurrentSessionUser } from "@/features/auth/service";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";

export const dynamic = "force-dynamic";

export default async function MfaPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeReturnPath((await searchParams).next);
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect(viaSignIn("/sign-in", next));
  }
  if (!user.mfaRequired || user.mfaVerified) {
    redirect(next);
  }

  const enrollment = await beginMfaEnrollment(user);
  const cookieStore = await cookies();
  const locale = resolveLocale(cookieStore.get(LOCALE_COOKIE_NAME)?.value);
  const dict = getDictionary(locale);

  return (
    <>
      <AppHeader title={dict.auth.mfaRequiredTitle} locale={locale} returnTo={viaSignIn("/mfa", next)} />
      <main id="main-content" className="shell-main stack-24" style={{ maxWidth: "640px" }}>
        <div className="stack-8">
          <h1 tabIndex={-1} style={{ textWrap: "balance" }}>
            {enrollment.alreadyEnrolled ? dict.auth.mfaRequiredTitle : dict.auth.mfaEnrollTitle}
          </h1>
        </div>
        <Panel padding={24}>
          <MfaForm
            next={next}
            labels={dict.auth}
            requiredText={dict.common.required}
            alreadyEnrolled={enrollment.alreadyEnrolled}
            qrDataUrl={enrollment.qrDataUrl}
            secretBase32={enrollment.secretBase32}
          />
        </Panel>
      </main>
    </>
  );
}
