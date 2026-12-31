import { cookies } from "next/headers";
import { NoAccess } from "@/components/app/NoAccess";
import { AppHeader } from "@/components/ui/AppHeader";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";

export default async function NotFound() {
  const locale = resolveLocale((await cookies()).get(LOCALE_COOKIE_NAME)?.value);
  return (
    <div className="lone-page">
      <AppHeader locale={locale} />
      <NoAccess dict={getDictionary(locale)} />
    </div>
  );
}
