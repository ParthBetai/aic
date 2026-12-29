import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AppHeader, PageTitle } from "@/components/ui/AppHeader";
import { AppLink } from "@/components/ui/AppLink";
import { Message } from "@/components/ui/Message";
import styles from "@/components/ui/ui.module.css";
import { SignInForm } from "@/components/auth/SignInForm";
import { safeReturnPath, viaSignIn } from "@/features/auth/rules";
import { getCurrentSessionUser } from "@/features/auth/service";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";
import { DEMO_PEOPLE, isDemo } from "@/lib/demo";
import { isDevPagesEnabled } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ signedOut?: string; next?: string }> }) {
  const user = await getCurrentSessionUser();
  const params = await searchParams;
  const next = safeReturnPath(params.next);
  if (user) {
    redirect(user.mfaRequired && !user.mfaVerified ? viaSignIn("/mfa", next) : next);
  }

  const cookieStore = await cookies();
  const locale = resolveLocale(cookieStore.get(LOCALE_COOKIE_NAME)?.value);
  const dict = getDictionary(locale);
  const showDevLinks = isDevPagesEnabled();

  return (
    <div className="lone-page">
      <PageTitle>{dict.auth.signInTitle}</PageTitle>
      <AppHeader locale={locale} />
      <main id="main-content" className="shell-main lone">
        <div className="stack-8">
          <h1 tabIndex={-1}>{dict.auth.signInTitle}</h1>
          <p>{dict.auth.signInIntro}</p>
        </div>

        {params.signedOut === "1" ? (
          <Message tone="success" title={dict.auth.signedOutTitle}>
            {dict.auth.signedOutBody}
          </Message>
        ) : null}

        <div className={styles.panel}>
          <SignInForm
            demo={isDemo ? DEMO_PEOPLE.map(({ role, email }) => ({ email, label: dict.roles[role] })) : []}
            next={next}
            secondStep={viaSignIn("/mfa", next)}
            labels={dict.auth}
            requiredText={dict.common.required}
          />
        </div>

        <p>
          <AppLink href="/notice">{dict.privacy.readNotice}</AppLink>
        </p>

        {showDevLinks ? (
          <div className="row-wrap">
            <AppLink href="/dev/inbox">{dict.auth.devInboxLink}</AppLink>
            <AppLink href="/dev/ui">{dict.auth.devUiLink}</AppLink>
          </div>
        ) : null}
      </main>
    </div>
  );
}
