import { cookies } from "next/headers";
import { NoAccess } from "@/components/app/NoAccess";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";

/** Inside the frame, which has the header already. */
export default async function NotFound() {
  return <NoAccess dict={getDictionary(resolveLocale((await cookies()).get(LOCALE_COOKIE_NAME)?.value))} />;
}
