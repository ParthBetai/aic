import type { AppLocale } from "@/config/app";

/** Offers the other language, in that language. The browser says which page it was pressed on, and it comes back to that one. */
export function LanguageButton({ locale, label, guide }: { locale: AppLocale; label: string; guide: string }) {
  const other = locale === "en" ? "hi" : "en";
  return (
    <form method="POST" action="/api/preferences/language" aria-label={label} data-guide={guide}>
      <button type="submit" name="lang" value={other} lang={other} className="language">
        {other === "hi" ? "हिन्दी" : "English"}
      </button>
    </form>
  );
}
