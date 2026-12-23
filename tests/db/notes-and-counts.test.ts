import crypto from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import type { SessionUser } from "@/features/auth/types";
import { listAssignments } from "@/features/mentoring/repo";
import {
  countMonth,
  MEASURE_KEYS,
  plannedByStartup,
  shiftMonth,
  SPLIT_KEYS,
  whereFor,
} from "@/features/reports/counts";
import { saveNotes } from "@/features/sessions/notes";
import { getSession, listEndedNotes, listParticipants, listSessions, listUnfinished } from "@/features/sessions/repo";
import type { NotePayload } from "@/features/sessions/schemas";
import { getStartup, listFigures, listStartups, listTimeline } from "@/features/startups/repo";
import { closeDbPools, withUserDb } from "@/lib/db";
import { istDay } from "@/lib/format";

const person = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ADMIN, PM1, PM2, SUNITA, MEERA, DEVENDRA, FARHAN] = [1, 2, 3, 11, 13, 14, 21].map(person) as [
  string, string, string, string, string, string, string,
];
const KAVERI = "30000000-0000-4000-8000-000000000001";
const NEEDS_UPDATE = "60000000-0000-4000-8000-000000000004";
const UPCOMING = "60000000-0000-4000-8000-000000000006";
const CANCELLED = "60000000-0000-4000-8000-000000000003";

const user = (id: string, role: SessionUser["role"]) => ({ id, role, language: "en" }) as SessionUser;
const save = (who: SessionUser, sessionId: string, patch: Partial<NotePayload>) =>
  withUserDb(who.id, (client) =>
    saveNotes(client, who, sessionId, {
      body: "",
      baseVersion: 0,
      finish: null,
      lines: [],
      nothing: false,
      suggested: null,
      ...patch,
    })
  );

async function ownerRows(sql: string): Promise<Record<string, unknown>[]> {
  const client = new Client({ connectionString: process.env.DATABASE_ADMIN_URL });
  await client.connect();
  try {
    return (await client.query(sql)).rows;
  } finally {
    await client.end();
  }
}

afterAll(closeDbPools);

describe("notes", () => {
  const mentor = user(SUNITA, "mentor");
  const manager = user(PM1, "portfolio_manager");

  it("arrive once however often they are sent, and are shared once", async () => {
    const [nikhil] = await withUserDb(PM1, async (client) => {
      const session = await getSession(client, NEEDS_UPDATE);
      return listParticipants(client, session?.assignmentId ?? "");
    });
    const line = {
      id: crypto.randomUUID(),
      action: "Record two lessons",
      ownerId: nikhil?.id ?? "",
      dueOn: "2027-01-10",
    };
    const payload = { body: "We chose the first two lessons.", finish: "held", lines: [line] } as const;
    const answers = [];
    for (let i = 0; i < 3; i += 1) answers.push(await save(mentor, NEEDS_UPDATE, { ...payload, lines: [line] }));

    expect(answers.map((a) => a.justShared)).toEqual([true, false, false]);
    expect(answers.map((a) => a.answer)).toEqual([{ version: 1 }, { version: 1 }, { version: 1 }]);
    expect(await ownerRows(`SELECT action FROM next_actions WHERE session_id = '${NEEDS_UPDATE}'`)).toHaveLength(1);
    expect(await ownerRows(`SELECT status FROM sessions WHERE id = '${NEEDS_UPDATE}'`)).toEqual([{ status: "held" }]);
  });

  it("keep both versions when two people change the same note", async () => {
    await save(manager, NEEDS_UPDATE, { body: "The manager's words.", baseVersion: 1 });
    const { answer } = await save(mentor, NEEDS_UPDATE, { body: "The mentor's words.", baseVersion: 1 });
    expect(answer).toEqual({ conflict: { body: "The manager's words.", version: 2 } });
    await save(mentor, NEEDS_UPDATE, { body: "The mentor's words.", baseVersion: 1 });
    const kept = `SELECT body, resolved_at IS NOT NULL AS settled FROM session_note_conflicts`;
    expect(await ownerRows(kept)).toEqual([{ body: "The mentor's words.", settled: false }]);

    await save(mentor, NEEDS_UPDATE, { body: "Both.", baseVersion: 2 });
    expect(await ownerRows(kept)).toEqual([{ body: "The mentor's words.", settled: true }]);
    expect(await ownerRows(`SELECT body, version, author_id FROM session_notes WHERE session_id = '${NEEDS_UPDATE}'`)).toEqual([
      { body: "Both.", version: 3, author_id: SUNITA },
    ]);
  });

  it("refuse a finish that is incomplete, too early, or not theirs, and save nothing from it", async () => {
    const overdue = "60000000-0000-4000-8000-000000000005";
    await expect(save(mentor, overdue, { finish: "held", nothing: true })).rejects.toThrow("notesNeeded");
    await expect(save(mentor, overdue, { body: "Words", finish: "held" })).rejects.toThrow("actionNeeded");
    const stranger = { id: crypto.randomUUID(), action: "x", ownerId: PM2, dueOn: "2027-01-10" };
    await expect(save(mentor, overdue, { body: "Words", finish: "held", lines: [stranger] })).rejects.toThrow("checkField");
    await expect(save(mentor, UPCOMING, { body: "Words", finish: "held", nothing: true })).rejects.toThrow("session_not_started");
    await expect(save(manager, CANCELLED, { body: "Words" })).rejects.toThrow("noAccess");
    await expect(save(user(FARHAN, "founder"), overdue, { body: "Words" })).rejects.toThrow("noAccess");
    await expect(save(user(MEERA, "mentor"), overdue, { body: "Words" })).rejects.toThrow("noAccess");
    await expect(save(user(PM2, "portfolio_manager"), overdue, { body: "Words" })).rejects.toThrow("noAccess");
    expect(await ownerRows(`SELECT 1 FROM session_notes WHERE session_id IN ('${overdue}', '${UPCOMING}', '${CANCELLED}')`)).toEqual([]);
  });
});

describe("counts", () => {
  it.each([
    ["admin", ADMIN],
    ["portfolio manager 1", PM1],
    ["portfolio manager 2", PM2],
  ])("every total matches its list and each split for %s", async (_name, id) => {
    const thisMonth = istDay().slice(0, 7);
    let compared = 0;
    await withUserDb(id, async (client) => {
      for (const month of [-2, -1, 0, 1].map((by) => shiftMonth(thisMonth, by))) {
        const counts = await countMonth(client, month);
        const total = counts.total[0];
        if (!total) throw new Error("A month always has a total row");
        expect(total.planned).toBe(total.held + total.missed + total.to_come + total.needs_update);
        for (const measure of MEASURE_KEYS) {
          const all = whereFor(month, measure, null);
          expect(await listSessions(client, all.where, all.params, "ASC")).toHaveLength(total[measure]);
          for (const split of SPLIT_KEYS) {
            expect(counts[split].reduce((sum, row) => sum + row[measure], 0)).toBe(total[measure]);
            for (const row of counts[split]) {
              const one = whereFor(month, measure, { by: split, value: row.id });
              expect(await listSessions(client, one.where, one.params, "ASC")).toHaveLength(row[measure]);
              compared += 1;
            }
          }
        }
        for (const [startupId, n] of await plannedByStartup(client, month)) {
          const one = whereFor(month, "planned", { by: "startup", value: startupId });
          expect(await listSessions(client, one.where, one.params, "ASC")).toHaveLength(n);
        }
      }
    });
    expect(compared).toBeGreaterThan(0);
  });
});

describe("what each role's pages read", () => {
  it("shows a specialist the startup but never its figures", async () => {
    await withUserDb(MEERA, async (client) => {
      expect((await listStartups(client)).map((s) => s.id)).toEqual([KAVERI]);
      expect(await listFigures(client, KAVERI)).toEqual([]);
    });
    await withUserDb(SUNITA, async (client) => expect(await listFigures(client, KAVERI)).toHaveLength(1));
  });

  it("leaves a mentor whose work ended with only the words and date of their own notes", async () => {
    await withUserDb(DEVENDRA, async (client) => {
      expect(await listStartups(client)).toEqual([]);
      expect(await getStartup(client, KAVERI)).toBeNull();
      expect(await listTimeline(client, KAVERI, "all")).toEqual([]);
      expect(await listAssignments(client, { mentorId: DEVENDRA })).toEqual([]);
      const notes = await listEndedNotes(client);
      expect(notes.map((n) => Object.keys(n).sort())).toEqual([["body", "id", "recordedAt"]]);
    });
    await withUserDb(person(15), async (client) => expect(await listEndedNotes(client)).toEqual([]));
  });

  it("shows founders their mentors by name and expertise, and carries open actions to the next session", async () => {
    await withUserDb(FARHAN, async (client) => {
      const live = (await listAssignments(client, { startupId: KAVERI })).filter((a) => a.live);
      expect(live.map((a) => a.mentorName).sort()).toEqual(["Meera Iyer", "Sunita Rao"]);
      expect(live.every((a) => a.expertise.length > 0)).toBe(true);
      expect((await listUnfinished(client, UPCOMING)).map((a) => a.action)).toEqual([
        "Share revised dealer margin sheet",
        "Introduce two Maharashtra co-ops",
      ]);
    });
  });
});
