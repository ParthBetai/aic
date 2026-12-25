import { cookies, headers } from "next/headers";
import { AppHeader } from "@/components/ui/AppHeader";
import { AppLink } from "@/components/ui/AppLink";
import { JoinForm } from "@/components/auth/JoinForm";
import { Message } from "@/components/ui/Message";
import { Panel } from "@/components/ui/Panel";
import styles from "@/components/ui/ui.module.css";
import { resolveTrustedClientIp } from "@/features/auth/rules";
import { lookupInvitationByToken } from "@/features/auth/service";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";
import { getServerEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function JoinPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  const cookieStore = await cookies();
  const headerStore = await headers();
  const env = getServerEnv();
  const locale = resolveLocale(cookieStore.get(LOCALE_COOKIE_NAME)?.value);
  const dict = getDictionary(locale);
  const token = params.token ?? "";

  const clientIp = resolveTrustedClientIp({
    headers: headerStore,
    trustProxy: env.TRUST_PROXY,
    trustedProxyIpsCsv: env.TRUSTED_PROXY_IPS,
    trustedProxySecret: env.TRUSTED_PROXY_SECRET,
  });

  const lookup = token.length >= 20 ? await lookupInvitationByToken(token, clientIp) : { valid: false };
  const returnTo = token ? `/join?token=${encodeURIComponent(token)}` : "/join";

  return (
    <>
      <AppHeader title={dict.auth.joinTitle} locale={locale} returnTo={returnTo} />
      <main id="main-content" className="shell-main stack-24" style={{ maxWidth: "680px" }}>
        <div className="stack-8">
          <h1 tabIndex={-1}>{dict.auth.joinTitle}</h1>
          <p className="muted-text">{dict.auth.joinIntro}</p>
        </div>

        {lookup.rateLimited ? (
          <Message tone="error">{dict.auth.tooManyAttemptsError}</Message>
        ) : !lookup.valid ? (
          <Message
            tone="error"
            title={dict.auth.invalidInviteTitle}
            action={<AppLink href="/sign-in">{dict.auth.signInAgainLink}</AppLink>}
          >
            {dict.auth.invalidInviteBody}
          </Message>
        ) : (
          <>
            <Panel className="stack-12" padding={24}>
              <h2>{dict.auth.noticeHeading}</h2>
              <p className="muted-text">
                {dict.auth.noticeVersionLabel}: {lookup.noticeVersion}
              </p>
              <p className={styles.userText}>{locale === "hi" ? lookup.noticeBodyHi : lookup.noticeBodyEn}</p>
            </Panel>

            <Panel padding={24}>
              <JoinForm
                token={token}
                noticeVersion={lookup.noticeVersion ?? ""}
                initialLocale={locale}
                labels={dict.auth}
                requiredText={dict.common.required}
              />
            </Panel>
          </>
        )}
      </main>
    </>
  );
}
