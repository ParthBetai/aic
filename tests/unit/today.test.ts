import { describe, expect, it } from "vitest";
import type { DataRequestRow } from "@/features/privacy/repo";
import { buildToday } from "@/features/today/items";
import type { LateSession, StartupSummary } from "@/features/today/repo";
import { byDay, greeting, howItIsGoing, waited, type StartupHealth } from "@/features/today/rules";
import { en } from "@/i18n/en";

const now = new Date();
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);
const well: StartupHealth = { hasMentor: true, hasAnchor: true, waiting: 0, lastHeldAt: daysAgo(3), createdAt: daysAgo(90), thisMonth: 2 };

describe("how a startup is going", () => {
  it.each<[Partial<StartupHealth>, string, boolean]>([
    [{}, "On track", false],
    [{ thisMonth: 1 }, "One more session needed this month", false],
    [{ thisMonth: 0 }, "No session with the anchor mentor this month", true],
    [{ lastHeldAt: daysAgo(29) }, "On track", false],
    [{ lastHeldAt: daysAgo(30) }, "No session for 30 days", true],
    [{ lastHeldAt: null }, "No session yet", true],
    [{ lastHeldAt: null, createdAt: daysAgo(5) }, "On track", false],
    [{ waiting: 1, lastHeldAt: daysAgo(40) }, "1 session needs notes", true],
    [{ hasAnchor: false, waiting: 2 }, "No anchor mentor yet", true],
  ])("%o reads as %s", (patch, text, attention) => {
    expect(howItIsGoing({ ...well, ...patch }, en, now)).toEqual({ text, attention });
  });
});

describe("today", () => {
  const late = (id: string, ended: number, patch: Partial<LateSession> = {}): LateSession => ({
    id, title: id, startupName: "Kaveri", mentorName: "Sunita Rao", endsAt: daysAgo(ended), mentorId: "m",
    answered: false, nudgedAt: null, ...patch,
  });
  const startup = (patch: Partial<StartupSummary>): StartupSummary => ({
    ...well, id: "s", name: "Kaveri", stage: "incubation", planned: 0, nextAt: null, ...patch,
  });

  it("puts the most serious first, then the oldest", () => {
    const { decisions } = buildToday(
      {
        late: [late("new", 3), late("old", 9)],
        suggested: [{ id: "time", title: "T", startupName: "K", mentorName: "S", suggestedAt: now, since: daysAgo(20) }],
        startups: [startup({ lastHeldAt: daysAgo(35) })],
        requests: [], dataRequests: [],
      },
      false,
      en
    );
    expect(decisions.map((item) => item.id)).toEqual(["quiet-s", "late-old", "late-new", "time-time"]);
    for (const item of decisions) expect(item.actions.length + (item.links?.length ?? 0)).toBeLessThanOrEqual(2);
  });

  it("lets staff write up a late session when its mentor has gone, not only call it missed", () => {
    const data = { late: [late("gone", 4, { mentorId: null, mentorName: null })], suggested: [], startups: [], requests: [], dataRequests: [] };
    const [item] = buildToday(data, false, en).decisions;
    expect(item?.actions.map((action) => action.label)).toEqual(["They did not meet"]);
    expect(item?.links?.map((link) => link.label)).toEqual(["Write the notes"]);
  });

  it("rests an item for two days after a reminder, then asks again", () => {
    const data = { late: [late("a", 4, { nudgedAt: daysAgo(1) }), late("b", 6, { nudgedAt: daysAgo(2) })], suggested: [], startups: [], requests: [], dataRequests: [] };
    const { decisions, resting } = buildToday(data, false, en);
    expect(decisions.map((item) => item.id)).toEqual(["late-b"]);
    expect(resting.map((session) => session.id)).toEqual(["a"]);
  });

  it("has nothing to decide about a quiet startup once a session is planned or no mentor exists", () => {
    const quiet = { lastHeldAt: daysAgo(60) };
    const startups = [startup({ ...quiet, nextAt: now }), startup({ ...quiet, hasMentor: false })];
    expect(buildToday({ late: [], suggested: [], startups, requests: [], dataRequests: [] }, false, en).decisions).toEqual([]);
  });

  it("shows an open data request to an admin only", () => {
    const request: DataRequestRow = {
      id: "r", personId: "p", personName: "Farhan Ali", personRole: "founder", type: "export", detail: "", status: "open",
      dueOn: "2027-01-22", answer: "", createdAt: now, closedAt: null,
    };
    const data = { late: [], suggested: [], startups: [], requests: [], dataRequests: [request, { ...request, id: "done", closedAt: now }] };
    expect(buildToday(data, true, en).decisions.map((item) => item.id)).toEqual(["data-r"]);
    expect(buildToday(data, false, en).decisions).toEqual([]);
  });

  it("greets by the clock in India and says how long something waited", () => {
    expect(greeting("Rohan Iyer", en, new Date("2026-12-23T06:29:00Z"))).toBe("Good morning, Rohan");
    expect(greeting("Rohan Iyer", en, new Date("2026-12-23T06:30:00Z"))).toBe("Good afternoon, Rohan");
    expect(greeting("Rohan Iyer", en, new Date("2026-12-23T11:30:00Z"))).toBe("Good evening, Rohan");
    expect([0, 1, 5].map((n) => waited(daysAgo(n), en))).toEqual(["Since today", "Waiting for 1 day", "Waiting for 5 days"]);
  });
});

describe("the next sessions by day", () => {
  // Already the 24th in India, still the 23rd in London.
  const read = new Date("2026-12-23T19:00:00Z");
  const at = (time: string) => ({ startsAt: new Date(`${time}:00+05:30`) });
  it.each<[string, string[], [string, number][]]>([
    ["nothing at all", [], [["2026-12-24", 0]]],
    ["only today", ["2026-12-24T09:00"], [["2026-12-24", 1]]],
    ["one more day", ["2026-12-24T09:00", "2026-12-26T09:00"], [["2026-12-24", 1], ["2026-12-26", 1]]],
    ["two more days", ["2026-12-24T09:00", "2026-12-25T00:10", "2027-01-02T23:50"], [["2026-12-24", 1], ["2026-12-25", 1], ["2027-01-02", 1]]],
    ["several in one day", ["2026-12-24T00:40", "2026-12-24T23:50", "2026-12-25T09:00", "2026-12-25T11:00"], [["2026-12-24", 2], ["2026-12-25", 2]]],
    ["none today", ["2026-12-25T09:00"], [["2026-12-24", 0], ["2026-12-25", 1]]],
  ])("%s", (_, times, expected) => {
    const sessions = times.map(at);
    const days = byDay(sessions, read);
    expect(days.map(({ day, sessions: own }) => [day, own.length])).toEqual(expected);
    expect(days.flatMap((one) => one.sessions)).toEqual(sessions);
  });
});

describe("how long something has waited", () => {
  it.each([
    ["2026-12-23T18:00", "2026-12-24T09:00", "Waiting for 1 day"],
    ["2026-12-24T08:00", "2026-12-24T23:00", "Since today"],
    ["2026-12-21T09:00", "2026-12-24T09:00", "Waiting for 3 days"],
  ])("since %s, read at %s: %s", (since, read, text) => {
    expect(waited(new Date(`${since}:00+05:30`), en, new Date(`${read}:00+05:30`))).toBe(text);
  });
});
