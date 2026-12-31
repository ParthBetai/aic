import Link from "next/link";
import type { ReactNode } from "react";
import { LanguageButton } from "@/components/ui/LanguageButton";
import { Logo } from "@/components/ui/Logo";
import { NavLinks, type NavItem } from "@/components/ui/NavLinks";
import { APP_CONFIG, type AppLocale } from "@/config/app";
import { getDictionary } from "@/i18n";
import { isDemo } from "@/lib/demo";

export interface AppHeaderProps {
  locale: AppLocale;
  navItems?: ReadonlyArray<NavItem>;
  /** Shows them around, once they are signed in. */
  help?: ReactNode;
  /** The way to the person's own account. */
  account?: ReactNode;
}

export function AppHeader({ locale, navItems = [], help, account }: AppHeaderProps) {
  const dict = getDictionary(locale);
  return (
    <header className="header">
      {isDemo ? <p className="banner">{dict.common.demo}</p> : null}
      <div className="header-bar">
        <Link href="/" className="brand" aria-label={APP_CONFIG.productName}>
          <Logo />
        </Link>
        {navItems.length > 0 ? <NavLinks items={navItems} label={dict.brand.menuLabel} guide={dict.guide.menu} /> : null}
        {help}
        <div className="header-tools">
          <LanguageButton locale={locale} label={dict.brand.languageSwitch} guide={dict.guide.language} />
          {account}
        </div>
      </div>
    </header>
  );
}

export function PageTitle({ children }: { children: string }) {
  return <title>{`${children} - ${APP_CONFIG.productName}`}</title>;
}
