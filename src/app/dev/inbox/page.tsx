import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/ui/AppHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Panel } from "@/components/ui/Panel";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";
import { readLocalInbox } from "@/lib/email";
import { isDevPagesEnabled } from "@/lib/env";
import { formatIstDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function DevInboxPage() {
  if (!isDevPagesEnabled()) {
    notFound();
  }

  const cookieStore = await cookies();
  const locale = resolveLocale(cookieStore.get(LOCALE_COOKIE_NAME)?.value);
  const dict = getDictionary(locale);
  const emails = readLocalInbox();

  return (
    <>
      <AppHeader title={"Local test inbox"}
        locale={locale}
        returnTo="/dev/inbox"
        navItems={[
          { href: "/dev/ui", label: dict.auth.devUiLink },
          { href: "/dev/inbox", label: dict.auth.devInboxLink, active: true },
        ]}
      />
      <main id="main-content" className="shell-main stack-24">
        <div className="stack-8">
          <h1 tabIndex={-1}>Local test inbox</h1>
          <p className="muted-text">
            Development only. Blocked in production. Catches emails written when EMAIL_TRANSPORT=file.
          </p>
        </div>

        {emails.length === 0 ? (
          <EmptyState
            title="No messages yet"
            body="Request a sign-in code or send an invitation to see it captured here."
          />
        ) : (
          <div className="stack-16">
            {emails.map((email) => (
              <Panel key={email.id} className="stack-8" padding={16}>
                <div className="row-wrap" style={{ justifyContent: "space-between" }}>
                  <strong>{email.subject}</strong>
                  <span className="muted-text">{formatIstDateTime(email.sentAt, "en-IN")}</span>
                </div>
                <p className="muted-text">
                  To: {email.to} | From: {email.from}
                </p>
                <pre style={{ margin: 0, whiteSpace: "pre-wrap", fontFamily: "inherit" }}>
                  {email.text}
                </pre>
              </Panel>
            ))}
          </div>
        )}
      </main>
    </>
  );
}
