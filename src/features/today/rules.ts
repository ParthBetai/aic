import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { istClock, istDay } from "@/lib/format";

/** An anchor mentor holds one session a month with each startup. Two is the target. */
export const SESSIONS_TARGET = 2;
export const QUIET_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;
export const daysSince = (since: Date, now = new Date()): number =>
  Math.max(0, Math.floor((now.getTime() - since.getTime()) / DAY_MS));

/** "1 day" or "5 days", to go inside another sentence. */
export function days(n: number, dict: Dictionary): string {
  return n === 1 ? dict.today.oneDay : fill(dict.today.manyDays, { n });
}

export function waited(since: Date, dict: Dictionary, now = new Date()): string {
  // Yesterday evening is not today, although fewer than 24 hours have passed.
  const n = Math.max(daysSince(since, now), istDay(since) < istDay(now) ? 1 : 0);
  return n === 0 ? dict.today.waitedToday : fill(dict.today.waited, { days: days(n, dict) });
}

/** Today, always, and after it the days that have a session, each with its own. The sessions come the earliest first. */
export function byDay<T extends { startsAt: Date }>(sessions: ReadonlyArray<T>, now = new Date()): { day: string; sessions: T[] }[] {
  const days = new Set([istDay(now), ...sessions.map((session) => istDay(session.startsAt))]);
  return [...days].map((day) => ({ day, sessions: sessions.filter((session) => istDay(session.startsAt) === day) }));
}

export function greeting(name: string, dict: Dictionary, now = new Date()): string {
  const clock = istClock(now);
  const text = clock < "12:00" ? dict.today.morning : clock < "17:00" ? dict.today.afternoon : dict.today.evening;
  return fill(text, { name: name.split(" ")[0] ?? name });
}

export interface StartupHealth {
  /** Someone to meet, of either kind. */
  hasMentor: boolean;
  hasAnchor: boolean;
  /** Past sessions with no answer, or held with notes missing after 48 hours. */
  waiting: number;
  /** Null when no session has been held yet. */
  lastHeldAt: Date | null;
  createdAt: Date;
  /** With the anchor mentor this month: held, still to come, or waiting for someone to say. */
  thisMonth: number;
}

export const isQuiet = (h: Pick<StartupHealth, "lastHeldAt" | "createdAt">, now = new Date()): boolean =>
  daysSince(h.lastHeldAt ?? h.createdAt, now) >= QUIET_DAYS;

/** One sentence on how a startup is going: the first thing that needs someone wins. */
export function howItIsGoing(h: StartupHealth, dict: Dictionary, now = new Date()): { text: string; attention: boolean } {
  const text = dict.today;
  if (!h.hasAnchor) return { text: text.noMentor, attention: true };
  if (h.waiting > 0) return { text: h.waiting === 1 ? text.waitingOne : fill(text.waitingMany, { n: h.waiting }), attention: true };
  if (isQuiet(h, now)) {
    return {
      text: h.lastHeldAt ? fill(text.quietFor, { days: days(daysSince(h.lastHeldAt, now), dict) }) : text.neverMet,
      attention: true,
    };
  }
  if (h.thisMonth === 0) return { text: text.nothingThisMonth, attention: true };
  return { text: h.thisMonth < SESSIONS_TARGET ? text.belowTarget : text.onTrack, attention: false };
}

/** The most serious first, then whatever has waited longest. */
export function bySeriousThenOldest(
  a: { serious: boolean; since: Date },
  b: { serious: boolean; since: Date }
): number {
  return Number(b.serious) - Number(a.serious) || a.since.getTime() - b.since.getTime();
}
