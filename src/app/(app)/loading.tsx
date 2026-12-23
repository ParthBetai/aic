import { cookies } from "next/headers";
import styles from "@/components/ui/ui.module.css";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";

export default async function Loading() {
  const dict = getDictionary(resolveLocale((await cookies()).get(LOCALE_COOKIE_NAME)?.value));
  return (
    <main id="main-content" className="shell-main stack-16" aria-busy="true">
      <title>{dict.common.loading}</title>
      <p role="status">{dict.common.loading}</p>
      <div className={styles.skeletonLine} />
      <div className={styles.skeletonLine} />
      <div className={styles.skeletonLine} />
    </main>
  );
}
