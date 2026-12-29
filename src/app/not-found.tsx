import { cookies } from "next/headers";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Card } from "@/components/ui/Panel";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";

export default async function NotFound() {
  const dict = getDictionary(resolveLocale((await cookies()).get(LOCALE_COOKIE_NAME)?.value));
  return (
    <main id="main-content" className="shell-main lone">
      <title>{dict.page.noAccessTitle}</title>
      <Card className="stack-16">
        <h1>{dict.page.noAccessTitle}</h1>
        <p>{dict.page.noAccessBody}</p>
        <div>
          <ButtonLink href="/">{dict.page.toStart}</ButtonLink>
        </div>
      </Card>
    </main>
  );
}
