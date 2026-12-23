import { APP_CONFIG } from "@/config/app";

const indianCurrencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

const istDateFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: APP_CONFIG.defaultTimeZone,
  day: "numeric",
  month: "short",
  year: "numeric",
});

const istDateTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: APP_CONFIG.defaultTimeZone,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const istTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: APP_CONFIG.defaultTimeZone,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/**
 * Formats whole rupees (bigint or safe integer) using Indian digit grouping,
 * e.g. 1250000n -> "₹12,50,000".
 */
export function formatInr(amount: bigint | number): string {
  const whole = typeof amount === "bigint" ? amount : BigInt(Math.trunc(amount));
  return indianCurrencyFormatter.format(whole);
}

/**
 * Formats a UTC Date or ISO string in Asia/Kolkata calendar date.
 */
export function formatIstDate(input: Date | string): string {
  const date = typeof input === "string" ? new Date(input) : input;
  return istDateFormatter.format(date);
}

/**
 * Formats a UTC Date or ISO string in Asia/Kolkata date and time.
 */
export function formatIstDateTime(input: Date | string): string {
  const date = typeof input === "string" ? new Date(input) : input;
  return istDateTimeFormatter.format(date);
}

/**
 * Formats a UTC Date or ISO string in Asia/Kolkata time only.
 */
export function formatIstTime(input: Date | string): string {
  const date = typeof input === "string" ? new Date(input) : input;
  return istTimeFormatter.format(date);
}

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
export function formatMonth(month: string): string {
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${month}-01T00:00:00Z`)
  );
}

/** Today in India as YYYY-MM-DD, or the date part of any moment in India. */
export function istDay(moment: Date = new Date()): string {
  return new Date(moment.getTime() + 330 * 60 * 1000).toISOString().slice(0, 10);
}

/** The clock time in India as HH:MM, ready for a time field. */
export function istClock(moment: Date): string {
  return new Date(moment.getTime() + 330 * 60 * 1000).toISOString().slice(11, 16);
}
