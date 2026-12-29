import { describe, expect, it } from "vitest";
import { buildBoard, TASKS } from "@/features/journeys/board";
import { bend, GAP_WIDTH, middleOf } from "@/features/journeys/lines";
import type { JourneyAction, JourneyData, JourneySession } from "@/features/journeys/repo";
import type { AssignmentRow } from "@/features/mentoring/repo";
import type { RequestRow, RequestState } from "@/features/requests/repo";
import type { StartupSummary } from "@/features/today/repo";
import { getDictionary } from "@/i18n";
import { istDay } from "@/lib/format";

const dict = getDictionary("en");
const day = (n: number) => new Date(Date.now() + n * 86_400_000);
const startup = (id: string): StartupSummary => ({
  id, name: `Startup ${id}`, stage: "incubation", planned: 1, nextAt: null, hasMentor: true, hasAnchor: true, waiting: 0,
  lastHeldAt: day(-3), createdAt: day(-90), thisMonth: 2,
});
const mentor = (id: string, startupId: string, name = "Sunita Rao"): AssignmentRow => ({
  id, startupId, startupName: `Startup ${startupId}`, mentorId: `person-${id}`, mentorName: name, headline: "", expertise: [], kind: "anchor",
  startsOn: "2026-10-01", endsOn: "2027-05-01", reason: null, live: true,
});
const session = (id: string, assignmentId: string, patch: Partial<JourneySession> = {}): JourneySession => ({
  id, title: `Session ${id}`, startsAt: day(-5), endsAt: day(-5), outcome: "needs_update", month: "2026-12", startupId: "a", assignmentId,
  mentorId: `person-${assignmentId}`, mentorName: "Sunita Rao", needsWrapUp: true, late: true, ...patch,
});
const action = (id: string, ownerId: string, dueOn: string): JourneyAction => ({
  id, action: `Action ${id}`, dueOn, ownerId, ownerName: "Farhan", sessionId: "s", assignmentId: "m1", startupId: "a",
});
const request = (state: RequestState): RequestRow => ({
  id: `r-${state}`, need: "Export papers", startupId: "a", startupName: "Startup a", stage: "incubation", vertical: "Emerging Tech", hasManager: true,
  mentorId: "secret-id", mentorName: "Meera Secret", declineReason: null, createdAt: day(-3), state, since: day(-3),
});
const data = (patch: Partial<JourneyData>): JourneyData => ({
  startups: [startup("a")], assignments: [mentor("m1", "a")], requests: [], sessions: [], actions: [], counts: null, ...patch,
});
const admin = { id: "admin", role: "admin" } as const;
const founder = { id: "f1", role: "founder" } as const;

describe("the journeys board", () => {
  it("hangs every row on one in the column before it", () => {
    const board = buildBoard(data({ sessions: [session("s1", "m1"), session("old", "gone")], requests: [request("choose")] }), admin, dict);
    const known = [board.startups, board.mentors].map((rows) => rows.map((row) => row.id));
    expect(board.mentors.every((row) => known[0]?.includes(row.from ?? ""))).toBe(true);
    expect(board.steps.map((row) => [row.id, row.from])).toEqual([["s1", "m1"], ["old", null], ["plan-m1", "m1"]]);
  });

  it("never gives a founder the name of a mentor who has not said yes", () => {
    const requests = (["choose", "approve", "asked", "unanswered", "refused"] as const).map(request);
    expect(JSON.stringify(buildBoard(data({ requests }), founder, dict))).not.toMatch(/Meera|secret-id/);
    expect(JSON.stringify(buildBoard(data({ requests: [request("asked")] }), admin, dict))).toContain("Meera Secret");
  });

  it("puts what is late first, and keeps every row", () => {
    const actions = ["2020-01-01", "2030-01-01", "2030-01-02", "2030-01-03"].map((due, index) => action(`${index}`, "f1", due));
    const { steps } = buildBoard(data({ actions, sessions: [session("s1", "m1", { late: false })] }), admin, dict);
    expect(steps.map((row) => row.title)).toEqual(["Action 0", "Session s1", "Action 1", "Action 2", "Action 3", "Schedule a session"]);
  });

  it("offers a task only where it can be done", () => {
    const today = istDay();
    const all = data({ sessions: [session("late", "m1"), session("new", "m1", { late: false, outcome: "held" }), session("old", "gone")], actions: [action("mine", "f1", today)] });
    const tasksOf = (id: string) => Object.keys(buildBoard(all, admin, dict).steps.find((row) => row.id === id)?.deeds ?? {}).sort();
    expect(tasksOf("late")).toEqual(["missed", "notes", "remind"]);
    expect(tasksOf("new")).toEqual(["notes"]);
    // Nobody is left to remind once the mentor's work has ended.
    expect(tasksOf("old")).toEqual(["missed", "notes"]);
    const ownerOf = (user: string) => buildBoard(data({ actions: [action("mine", "f1", today)] }), { id: user, role: "founder" }, dict).steps[0]?.deeds.done;
    expect(ownerOf("f1")).toMatchObject({ body: { done: true } });
    expect(ownerOf("f2")).toBeUndefined();
    for (const [role, tasks] of Object.entries(TASKS)) {
      const { startups, mentors, steps } = buildBoard(all, { id: "x", role: role as keyof typeof TASKS }, dict);
      expect([...startups, ...mentors, ...steps].flatMap((row) => Object.keys(row.deeds)).filter((task) => !tasks.includes(task as never)), role).toEqual([]);
    }
  });

  it("counts what waits on each person, late ones first", () => {
    const { people } = buildBoard(data({ sessions: [session("s1", "m1"), session("s2", "m1", { late: false })], actions: [action("1", "f1", "2030-01-01")] }), admin, dict);
    expect(people.map(({ name, todo, late }) => [name, todo, late])).toEqual([["Sunita Rao", 2, 1], ["Farhan", 1, 0]]);
    const waitingOn = (state: RequestState) => buildBoard(data({ requests: [request(state)] }), admin, dict).people.map(({ name, todo }) => [name, todo]);
    expect(waitingOn("asked")).toEqual([["Meera Secret", 1], ["Sunita Rao", 0]]);
    // Only proposed: the admin has to decide, and the mentor knows nothing yet.
    expect(waitingOn("approve")).toEqual([["Sunita Rao", 0]]);
  });
});

describe("the lines between columns", () => {
  it("start and end in the middle of their rows", () => {
    expect(middleOf(0, 2, 340)).toBe(85);
    expect(bend(85, 85, 20)).toBe(`M0 85H${GAP_WIDTH}`);
    expect(bend(85, 34, 20)).toMatch(new RegExp(`^M0 85H10Q20 85 20 75V44Q20 34 30 34H${GAP_WIDTH}$`));
  });
});
