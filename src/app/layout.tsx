import { cookies } from "next/headers";
import "./globals.css";
import "./frame.css";
import { fontClasses } from "./fonts";
import { IconSet } from "@/components/ui/IconSet";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";
import { resolveTheme, THEME_COOKIE } from "@/lib/theme";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const locale = resolveLocale(cookieStore.get(LOCALE_COOKIE_NAME)?.value);
  const dict = getDictionary(locale);

  return (
    <html lang={locale} data-theme={resolveTheme(cookieStore.get(THEME_COOKIE)?.value)} className={fontClasses}>
      <body>
        <a href="#main-content" className="skip-link visually-hidden">
          {dict.brand.skipToContent}
        </a>
        <IconSet />
        {children}
      </body>
    </html>
  );
}
