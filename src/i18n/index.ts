import { en, type Dictionary } from "@/i18n/en";
import { hi } from "@/i18n/hi";
import type { AppLocale } from "@/config/app";

const dictionaries: Record<AppLocale, Dictionary> = {
  en,
  hi,
};

export function resolveLocale(input?: string | null): AppLocale {
  return input === "hi" ? "hi" : "en";
}

export function getDictionary(locale: AppLocale): Dictionary {
  return dictionaries[locale];
}

export const LOCALE_COOKIE_NAME = "aic_lang";
