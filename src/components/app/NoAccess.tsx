import { ButtonLink } from "@/components/ui/ButtonLink";
import { PageTop } from "@/components/ui/PageTop";
import type { Dictionary } from "@/i18n/en";

/** For an address that leads nowhere, or to something this person may not see. The two look the same on purpose. */
export function NoAccess({ dict }: { dict: Dictionary }) {
  return (
    <main id="main-content" className="shell-main last-resort">
      <title>{dict.page.noAccessTitle}</title>
      <PageTop title={dict.page.noAccessTitle} lead={dict.page.noAccessBody}>
        <ButtonLink href="/">{dict.page.toStart}</ButtonLink>
      </PageTop>
    </main>
  );
}
