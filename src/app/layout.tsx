import { cookies } from "next/headers";
import "./globals.css";
import { fontClasses } from "./fonts";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const locale = resolveLocale(cookieStore.get(LOCALE_COOKIE_NAME)?.value);
  const dict = getDictionary(locale);

  return (
    <html lang={locale} className={fontClasses}>
      <body>
        <a href="#main-content" className="skip-link visually-hidden">
          {dict.brand.skipToContent}
        </a>
        {children}
      </body>
    </html>
  );
}
