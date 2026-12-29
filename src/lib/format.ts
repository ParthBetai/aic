import { TIME_ZONE } from "@/config/app";

const formatters = new Map<string, Intl.DateTimeFormat>();

/** dateLocale comes from the language file (brand.dateLocale), so a date always matches the words around it. */
function format(input: Date | string, dateLocale: string, options: Intl.DateTimeFormatOptions): string {
  const key = `${dateLocale}${Object.keys(options).join()}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(dateLocale, { timeZone: TIME_ZONE, ...options });
    formatters.set(key, formatter);
  }
  // "12:30 am" and "दोपहर 3:55" stay together at the end of a line.
  return formatter.format(new Date(input)).replace(/\s(?=[ap]m$|\d{1,2}:\d{2}$)/i, "\u00a0");
}

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
// Hindi says which part of the day it is instead of am and pm.
const clockOptions = (dateLocale: string): Intl.DateTimeFormatOptions => ({
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  ...(dateLocale.startsWith("hi") ? { dayPeriod: "short" } : {}),
});

/**
 * Formats whole rupees (bigint or safe integer) using Indian digit grouping,
 * e.g. 1250000n -> "₹12,50,000".
 */
export function formatInr(amount: bigint | number): string {
  const whole = typeof amount === "bigint" ? amount : BigInt(Math.trunc(amount));
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(whole);
}

export const formatIstDate = (input: Date | string, dateLocale: string): string => format(input, dateLocale, DAY);

export const formatIstDateTime = (input: Date | string, dateLocale: string): string =>
  format(input, dateLocale, { ...DAY, ...clockOptions(dateLocale) });

/** Without the year, for a small space where the day is close. */
export const formatIstSoon = (input: Date | string, dateLocale: string): string =>
  format(input, dateLocale, { day: "numeric", month: "short", ...clockOptions(dateLocale) });

export const formatIstDay = (input: Date | string, dateLocale: string): string =>
  format(input, dateLocale, { day: "numeric", month: "short" });

export const formatIstTime = (input: Date | string, dateLocale: string): string =>
  format(input, dateLocale, clockOptions(dateLocale));

/**
 * Builds deterministic initials (max 2 characters) for circular initials markers.
 */
export function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0]?.[0] ?? "";
  const second = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + second).toUpperCase();
}

/** "2026-12" to "December 2026". */
export const formatMonth = (month: string, dateLocale: string): string =>
  format(`${month}-01T00:00:00Z`, dateLocale, { month: "long", year: "numeric" });

/** Today in India as YYYY-MM-DD, or the date part of any moment in India. */
export function istDay(moment: Date = new Date()): string {
  return new Date(moment.getTime() + 330 * 60 * 1000).toISOString().slice(0, 10);
}

/** The clock time in India as HH:MM, ready for a time field. */
export function istClock(moment: Date): string {
  return new Date(moment.getTime() + 330 * 60 * 1000).toISOString().slice(11, 16);
}
