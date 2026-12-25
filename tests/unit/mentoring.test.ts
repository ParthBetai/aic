import { describe, expect, it } from "vitest";
import { isWithinAvailability, type AvailabilitySlot } from "@/features/mentoring/availability";
import { lastSentence } from "@/features/sessions/last-sentence";
import type { NoteDraft } from "@/features/sessions/draft-store";
import { afterAnswer, follow, nextPayload } from "@/features/sessions/use-note-draft";
import { figuresSchema } from "@/features/startups/schemas";
import { shiftMonth } from "@/features/reports/counts";
import { istMoment } from "@/lib/validation";

const tuesday: AvailabilitySlot = { kind: "recurring", weekday: 2, date: null, start: "10:00", end: "13:00" };

describe("availability", () => {
  it.each([
    ["inside", "2026-12-22", "10:00", 60, true],
    ["up to the last minute", "2026-12-22", "12:00", 60, true],
    ["runs over the end", "2026-12-22", "12:30", 60, false],
    ["starts too early", "2026-12-22", "09:45", 60, false],
    ["wrong day", "2026-12-23", "10:00", 60, false],
  ])("weekly time: %s", (_name, date, time, minutes, expected) => {
    expect(isWithinAvailability([tuesday], istMoment(date, time), minutes)).toBe(expected);
  });

  it("follows single dates before the weekly pattern", () => {
    const away: AvailabilitySlot = { ...tuesday, kind: "unavailable_override", weekday: null, date: "2026-12-22" };
    const extra: AvailabilitySlot = { ...away, kind: "available_override", date: "2026-12-23" };
    expect(isWithinAvailability([tuesday, away], istMoment("2026-12-22", "10:00"), 60)).toBe(false);
    expect(isWithinAvailability([tuesday, away], istMoment("2026-12-29", "10:00"), 60)).toBe(true);
    expect(isWithinAvailability([tuesday, extra], istMoment("2026-12-23", "10:00"), 60)).toBe(true);
  });

  it("takes a day off, or a date that has passed, as silence about the other days", () => {
    const off: AvailabilitySlot = { ...tuesday, kind: "unavailable_override", weekday: null, date: "2027-01-26" };
    const once: AvailabilitySlot = { ...off, kind: "available_override", date: "2027-01-20" };
    const at = (slots: AvailabilitySlot[], date: string, now: string) =>
      isWithinAvailability(slots, istMoment(date, "11:00"), 60, istMoment(now, "09:00"));
    expect(at([off], "2027-01-12", "2027-01-05")).toBe(true);
    expect(at([off], "2027-01-26", "2027-01-05")).toBe(false);
    expect(at([once], "2027-02-10", "2027-01-05")).toBe(false);
    expect(at([once], "2027-02-10", "2027-01-21")).toBe(true);
  });

  it("never warns about a mentor who shared no times", () => {
    expect(isWithinAvailability([], istMoment("2026-12-22", "03:00"), 60)).toBe(true);
  });
});

describe("notes kept on the device", () => {
  const draft: NoteDraft = {
    body: "First",
    baseVersion: 0,
    lines: [],
    nothing: false,
    suggested: null,
    finish: null,
    inflight: null,
    conflict: null,
  };
  const saved = { body: "", version: 0 };

  it("sends an unanswered payload again unchanged, even after more typing", () => {
    const sent = nextPayload(draft, saved);
    expect(sent).toMatchObject({ body: "First", baseVersion: 0 });
    expect(nextPayload({ ...draft, body: "First and second", inflight: sent }, saved)).toBe(sent);
  });

  it("keeps what was typed while sending, then sends it on the new version", () => {
    const sent = nextPayload(draft, saved);
    if (!sent) throw new Error("expected a payload");
    const rest = afterAnswer({ ...draft, body: "First and second", inflight: sent }, sent, { version: 1 });
    expect(rest && nextPayload(rest, { body: "First", version: 1 })).toMatchObject({
      body: "First and second",
      baseVersion: 1,
    });
    expect(afterAnswer({ ...draft, inflight: sent }, sent, { version: 1 })).toBeNull();
  });

  it("holds a finish pressed during an earlier save, with its actions", () => {
    const sent = nextPayload(draft, saved);
    if (!sent) throw new Error("expected a payload");
    const lines = [{ id: "a", action: "Send quote", ownerId: "b", dueOn: "2026-12-30" }];
    const rest = afterAnswer({ ...draft, lines, finish: "held", inflight: sent }, sent, { version: 1 });
    expect(rest && nextPayload(rest, { body: "First", version: 1 })).toMatchObject({ finish: "held", lines });
  });

  it("lets a colleague's words in while only an action is open, and keeps both once words were typed", () => {
    const line = { id: "a", action: "Send quote", ownerId: "", dueOn: "" };
    const open: NoteDraft = { ...draft, body: "Shared", baseBody: "Shared", baseVersion: 1, lines: [line] };
    const newer = { body: "Shared, and more", version: 2 };
    expect(follow(open, newer)).toMatchObject({ body: "Shared, and more", baseVersion: 2, lines: [line] });
    expect(nextPayload(follow(open, newer), newer)).toBeNull();
    expect(nextPayload(follow({ ...open, finish: "held" }, newer), newer)).toMatchObject({ body: "Shared, and more", baseVersion: 2 });
    expect(follow({ ...open, body: "Mine" }, newer)).toMatchObject({ body: "Mine", baseVersion: 1 });
    // The page can hold an older copy than the device. That is not a colleague's change.
    expect(follow(open, { body: "Old", version: 0 })).toMatchObject({ body: "Shared", baseVersion: 1 });
  });

  it("sends nothing while two versions wait for a choice", () => {
    const sent = nextPayload(draft, saved);
    if (!sent) throw new Error("expected a payload");
    const rest = afterAnswer(draft, sent, { conflict: { body: "Theirs", version: 4 } });
    expect(rest).toMatchObject({ body: "First", conflict: { body: "Theirs" } });
    expect(rest && nextPayload(rest, saved)).toBeNull();
  });
});

describe("small rules", () => {
  it("suggests the last sentence as the action", () => {
    expect(lastSentence("We met. Farhan will send the quote.")).toBe("Farhan will send the quote.");
    expect(lastSentence("हम मिले। अगली बार दाम देखेंगे।")).toBe("अगली बार दाम देखेंगे।");
    expect(lastSentence("  ")).toBe("");
  });

  it("reads Indian grouping and refuses a year that does not follow on", () => {
    expect(figuresSchema.parse({ year: "2026-27", revenue: "₹12,50,000", funding: "0" }).revenue).toBe("1250000");
    expect(figuresSchema.safeParse({ year: "2099-00", revenue: "1", funding: "0" }).success).toBe(true);
    expect(figuresSchema.safeParse({ year: "2026-28", revenue: "1", funding: "0" }).success).toBe(false);
    expect(figuresSchema.safeParse({ year: "2026-27", revenue: "-5", funding: "0" }).success).toBe(false);
  });

  it("steps over a year end", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
  });
});
