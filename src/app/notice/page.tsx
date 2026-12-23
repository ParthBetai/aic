import { cookies } from "next/headers";
import { AppHeader } from "@/components/ui/AppHeader";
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
  const about = (version: string, date: Date) =>
    fill(text.noticeFrom, { version, date: formatIstDate(date, dict.brand.dateLocale) });
  return (
    <>
      <AppHeader title={dict.auth.noticeHeading} locale={locale} returnTo="/notice" />
      <main id="main-content" className={`shell-main stack-24 ${styles.userText}`}>
        <h1>{dict.auth.noticeHeading}</h1>
        {current ? (
          <div className={`stack-12 ${styles.narrow}`}>
            <p className="muted-text">{about(current.version, current.publishedAt)}</p>
            <p className={styles.noteBody}>{current[locale]}</p>
          </div>
        ) : (
          <p>{text.noticeNone}</p>
        )}
        {earlier.length > 0 ? (
          <section className={`stack-12 ${styles.narrow}`}>
            <h2>{text.noticeEarlier}</h2>
            {earlier.map((notice) => (
              <Disclosure key={notice.version} summary={about(notice.version, notice.publishedAt)}>
                <p className={styles.noteBody}>{notice[locale]}</p>
              </Disclosure>
            ))}
          </section>
        ) : null}
        <p>
          <AppLink href="/">{dict.page.toStart}</AppLink>
        </p>
      </main>
    </>
  );
}
