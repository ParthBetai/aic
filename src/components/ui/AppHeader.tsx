import Link from "next/link";
import { APP_CONFIG, type AppLocale } from "@/config/app";
import { getDictionary } from "@/i18n";
import styles from "@/components/ui/ui.module.css";
import { isDemo } from "@/lib/demo";

export interface HeaderNavItem {
  href: string;
  label: string;
  active?: boolean;
}

export interface AppHeaderProps {
  title: string;
  locale: AppLocale;
  navItems?: ReadonlyArray<HeaderNavItem>;
  returnTo: string;
  accountLink?: { href: string; label: string } | undefined;
}

export function AppHeader({ title, locale, navItems = [], returnTo, accountLink }: AppHeaderProps) {
  const dict = getDictionary(locale);

  return (
    <header className={styles.header}>
      {isDemo ? <p className={styles.offlineBanner}>{dict.common.demo}</p> : null}
      <title>{`${title} - ${APP_CONFIG.productName}`}</title>
      <div className={styles.headerInner}>
        <Link href="/" className={styles.headerBrand}>
          {APP_CONFIG.productName}
        </Link>

        {navItems.length > 0 ? (
          <nav aria-label={dict.brand.menuLabel}>
            <ul className={styles.headerNavList}>
              {navItems.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={item.active ? "page" : undefined}
                    className={[
                      styles.headerLink,
                      item.active ? styles.headerLinkActive : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}

        <div className={styles.headerRight}>
          {accountLink ? (
            <Link href={accountLink.href} className={styles.headerLink}>
              {accountLink.label}
            </Link>
          ) : null}
          <form method="POST" action="/api/preferences/language" className={styles.langGroup} aria-label={dict.brand.languageSwitch}>
            <input type="hidden" name="returnTo" value={returnTo} />
            <button
              type="submit"
              name="lang"
              value="en"
              aria-pressed={locale === "en"}
              className={[styles.langButton, locale === "en" ? styles.langButtonActive : ""]
                .filter(Boolean)
                .join(" ")}
            >
              English
            </button>
            <button
              type="submit"
              name="lang"
              value="hi"
              lang="hi"
              aria-pressed={locale === "hi"}
              className={[styles.langButton, locale === "hi" ? styles.langButtonActive : ""]
                .filter(Boolean)
                .join(" ")}
            >
              हिन्दी
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
