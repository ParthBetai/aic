import { APP_CONFIG } from "@/config/app";
import { lastSentence } from "@/features/sessions/last-sentence";

const MONTH_LOCALES = APP_CONFIG.speechLocales;
const TOMORROW = ["tomorrow", "कल", "আগামীকাল"];
const DAY_MS = 86_400_000;
const isoDay = (date: Date) => date.toISOString().slice(0, 10);

/** Matches a whole word. Hindi and Bengali add endings to a word, so only a Latin letter after it rules it out. */
const has = (text: string, word: string) => new RegExp(`(?<![\\p{L}\\p{M}])${word}(?![a-z])`, "iu").test(text);
const names = (options: Intl.DateTimeFormatOptions, date: Date) =>
  MONTH_LOCALES.map((locale) => new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(date));

/** The next day these words name, or "". Today is YYYY-MM-DD in India. */
export function dateIn(words: string, today: string): string {
  const text = words
    .normalize("NFC")
    .replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))
    .replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - 0x09e6));
  const start = new Date(`${today}T00:00:00Z`);

  for (let month = 0; month < 12; month += 1) {
    const sample = new Date(Date.UTC(2026, month, 1));
    const spellings = [...names({ month: "long" }, sample), ...names({ month: "short" }, sample).slice(0, 1)]
      .map((name) => name.normalize("NFC"))
      .join("|");
    const found = new RegExp(
      `(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:${spellings})(?![a-z])|(?<![\\p{L}\\p{M}])(?:${spellings})\\s+(\\d{1,2})(?!\\d)`,
      "iu"
    ).exec(text);
    if (!found) continue;
    const day = Number(found[1] ?? found[2]);
    for (const year of [start.getUTCFullYear(), start.getUTCFullYear() + 1]) {
      const date = new Date(Date.UTC(year, month, day));
      if (date.getUTCMonth() === month && date >= start) return isoDay(date);
    }
  }
  if (TOMORROW.some((word) => has(text, word))) return isoDay(new Date(start.getTime() + DAY_MS));
  for (let ahead = 1; ahead <= 7; ahead += 1) {
    const date = new Date(start.getTime() + ahead * DAY_MS);
    if (names({ weekday: "long" }, date).some((name) => has(text, name.normalize("NFC")))) return isoDay(date);
  }
  return "";
}

/** People usually end with what happens next. This fills in what the words say, for a person to check. */
export function suggestAction(words: string, people: ReadonlyArray<{ id: string; name: string }>, today: string) {
  const action = lastSentence(words);
  const spoken = new Set(action.toLowerCase().match(/[\p{L}\p{M}]+/gu));
  const named = people.filter((person) => spoken.has((person.name.split(" ")[0] ?? "").toLowerCase()));
  return { action, ownerId: named.length === 1 && named[0] ? named[0].id : "", dueOn: dateIn(action, today) };
}
