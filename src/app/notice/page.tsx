import { Panel } from "@/components/ui/Panel";
import { PageTop } from "@/components/ui/PageTop";
import { cookies } from "next/headers";
import { AppHeader, PageTitle } from "@/components/ui/AppHeader";
import { AppLink } from "@/components/ui/AppLink";
import { Disclosure } from "@/components/ui/Disclosure";
import styles from "@/components/ui/ui.module.css";
import { listNotices } from "@/features/privacy/repo";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";
import { fill } from "@/i18n/fill";
import { withAuthDb } from "@/lib/db";
import { formatIstDate } from "@/lib/format";

/** Open to anyone, because people read it before they have an account. */
export default async function NoticePage() {
  const locale = resolveLocale((await cookies()).get(LOCALE_COOKIE_NAME)?.value);
  const dict = getDictionary(locale);
  const text = dict.privacy;
  const [current, ...earlier] = await withAuthDb(listNotices);
  const about = (version: string, date: Date) => fill(text.noticeFrom, { version, date: formatIstDate(date, dict.brand.dateLocale) });
  return (
    <div className="lone-page">
      <PageTitle>{dict.auth.noticeHeading}</PageTitle>
      <AppHeader locale={locale} />
      <main id="main-content" className={`shell-main lone ${styles.userText}`}>
        <PageTop title={dict.auth.noticeHeading} tall />
        {current ? (
          <Panel id="current" title={dict.panels.noticeReadTitle} about={dict.panels.noticeRead} showAbout>
            <p>{current[locale]}</p>
            <p className="muted-text">{about(current.version, current.publishedAt)}</p>
          </Panel>
        ) : (
          <p>{text.noticeNone}</p>
        )}
        {earlier.length > 0 ? (
          <Panel id="earlier" title={text.noticeEarlier} about={dict.panels.noticeEarlier}>
            <div>
              {earlier.map((notice) => (
                <Disclosure key={notice.version} summary={about(notice.version, notice.publishedAt)}>
                  <p>{notice[locale]}</p>
                </Disclosure>
              ))}
            </div>
          </Panel>
        ) : null}
        <p>
          <AppLink href="/">{dict.page.toStart}</AppLink>
        </p>
      </main>
    </div>
  );
}
