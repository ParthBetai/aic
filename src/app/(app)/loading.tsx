import { cookies } from "next/headers";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";

export default async function Loading() {
  const dict = getDictionary(resolveLocale((await cookies()).get(LOCALE_COOKIE_NAME)?.value));
  return (
    <main id="main-content" className="shell-main" aria-busy="true">
      <title>{dict.common.loading}</title>
      <div className="field field-waiting">
        <p role="status" className="visually-hidden">
          {dict.common.loading}
        </p>
        <div className="waiting-line" />
        <div className="waiting-line" />
      </div>
      <div className="stack-24">
        {["24%", "45%", "60%"].map((width) => (
          <div key={width} className="waiting-line" style={{ width }} />
        ))}
      </div>
    </main>
  );
}
