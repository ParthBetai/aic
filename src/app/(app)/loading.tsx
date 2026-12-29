import { cookies } from "next/headers";
import styles from "@/components/ui/ui.module.css";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";

export default async function Loading() {
  const dict = getDictionary(resolveLocale((await cookies()).get(LOCALE_COOKIE_NAME)?.value));
  return (
    <main id="main-content" className="shell-main" aria-busy="true">
      <title>{dict.common.loading}</title>
      <div className="title-row">
        <p role="status">{dict.common.loading}</p>
      </div>
      {["45%", "60%"].map((width) => (
        <div key={width} className={`${styles.panel} skeleton`}>
          <div className="skeleton-line" style={{ width: "24%" }} />
          <div className="skeleton-line" style={{ width }} />
          <div className="skeleton-line" style={{ width: "80%" }} />
        </div>
      ))}
    </main>
  );
}
