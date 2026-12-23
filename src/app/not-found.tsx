import { cookies } from "next/headers";
import { AppLink } from "@/components/ui/AppLink";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";

export default async function NotFound() {
  const dict = getDictionary(resolveLocale((await cookies()).get(LOCALE_COOKIE_NAME)?.value));
  return (
    <main id="main-content" className="shell-main stack-16">
      <title>{dict.page.noAccessTitle}</title>
      <h1>{dict.page.noAccessTitle}</h1>
      <p>{dict.page.noAccessBody}</p>
      <p>
        <AppLink href="/">{dict.page.toStart}</AppLink>
      </p>
    </main>
  );
}
