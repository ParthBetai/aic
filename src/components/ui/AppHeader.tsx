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
  /** Round buttons before and after the language. */
  before?: ReactNode;
  after?: ReactNode;
}

export function AppHeader({ locale, navItems = [], before, after }: AppHeaderProps) {
  const dict = getDictionary(locale);
  return (
    <header className="header">
      {isDemo ? <p className="banner">{dict.common.demo}</p> : null}
      <div className="header-bar">
        <Link href="/" className="brand" aria-label={APP_CONFIG.productName}>
          <Logo />
        </Link>
        {navItems.length > 0 ? <NavLinks items={navItems} label={dict.brand.menuLabel} /> : null}
        <div className="header-tools">
          {before}
          <LanguageButton locale={locale} label={dict.brand.languageSwitch} />
          {after}
        </div>
      </div>
    </header>
  );
}

export function PageTitle({ children }: { children: string }) {
  return <title>{`${children} - ${APP_CONFIG.productName}`}</title>;
}
