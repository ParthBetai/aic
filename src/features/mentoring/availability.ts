import { istClock, istDay } from "@/lib/format";

export interface AvailabilitySlot {
  kind: "recurring" | "available_override" | "unavailable_override";
  /** 0 is Sunday. */
  weekday: number | null;
  /** YYYY-MM-DD */
  date: string | null;
  /** HH:MM */
  start: string;
  end: string;
}

/**
 * True when the whole session fits a time the mentor shared. A mentor who shared none is outside only on a day off.
 * shortcut: a session across two touching slots counts as outside; join slots first if mentors enter them that way.
 */
export function isWithinAvailability(
  slots: ReadonlyArray<AvailabilitySlot>,
  startsAt: Date,
  minutes: number,
  now = new Date()
): boolean {
  const toMinutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
  const date = istDay(startsAt);
  const weekday = new Date(date).getUTCDay();
  const from = toMinutes(istClock(startsAt));
  const to = from + minutes;

  const today = slots.filter((s) => (s.kind === "recurring" ? s.weekday === weekday : s.date === date));
  const blocked = today.some(
    (s) => s.kind === "unavailable_override" && from < toMinutes(s.end) && to > toMinutes(s.start)
  );
  const shared = slots.some((s) => s.kind === "recurring" || (s.kind === "available_override" && (s.date ?? "") >= istDay(now)));
  return (
    !blocked &&
    (!shared || today.some((s) => s.kind !== "unavailable_override" && from >= toMinutes(s.start) && to <= toMinutes(s.end)))
  );
}
