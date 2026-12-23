import type { Metadata } from "next";
import { cookies } from "next/headers";
import "@fontsource/bricolage-grotesque/600.css";
import "@fontsource/bricolage-grotesque/700.css";
import "@fontsource/figtree/400.css";
import "@fontsource/figtree/500.css";
import "@fontsource/figtree/600.css";
import "@fontsource/noto-sans-devanagari/400.css";
import "@fontsource/noto-sans-devanagari/500.css";
import "@fontsource/noto-sans-devanagari/600.css";
import "@fontsource/noto-sans-devanagari/700.css";
import "@fontsource/noto-sans-bengali/400.css";
import "@fontsource/noto-sans-bengali/500.css";
import "@fontsource/noto-sans-bengali/600.css";
import "./globals.css";
import { APP_CONFIG } from "@/config/app";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";

export const metadata: Metadata = {
  title: APP_CONFIG.productName,
  description: "Mentoring portal for AIC incubator programmes.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const locale = resolveLocale(cookieStore.get(LOCALE_COOKIE_NAME)?.value);
  const dict = getDictionary(locale);

  return (
    <html lang={locale}>
      <body>
        <a href="#main-content" className="skip-link visually-hidden">
          {dict.brand.skipToContent}
        </a>
        {children}
      </body>
    </html>
  );
}
