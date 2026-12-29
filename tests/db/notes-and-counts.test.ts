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
import { listStartupSummaries } from "@/features/today/repo";
import { howItIsGoing } from "@/features/today/rules";
import { en } from "@/i18n/en";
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

  it("ask for no new time once AIC has confirmed it, however late the same answer comes again", async () => {
    const id = crypto.randomUUID();
    await ownerRows(
      `INSERT INTO sessions (id, assignment_id, title, starts_at, duration_minutes, mode, place_or_link, status, scheduled_by)
       VALUES ('${id}', '50000000-0000-4000-8000-000000000001', 'Moved', now() - INTERVAL '1 day', 60, 'online', 'x', 'planned', '${PM1}')`
    );
    const answer = { finish: "moved", suggested: { date: "2027-01-12", time: "10:00" } } as const;
    const waiting = `SELECT suggested_starts_at IS NOT NULL AS waiting FROM sessions WHERE id = '${id}'`;
    await save(mentor, id, answer);
    expect(await ownerRows(waiting)).toEqual([{ waiting: true }]);
    await withUserDb(PM1, async (client) => {
      await client.query(`SELECT set_config('app.change_reason', 'The mentor suggested this time.', true)`);
      await client.query(`UPDATE sessions SET starts_at = suggested_starts_at WHERE id = $1`, [id]);
    });
    await save(mentor, id, answer);
    expect(await ownerRows(waiting)).toEqual([{ waiting: false }]);
    await ownerRows(`DELETE FROM sessions WHERE id = '${id}'`);
  });

  it.each([["missed", "held"], ["held", "missed"]] as const)("sent again as %s, leave a correction to %s alone", async (finish, corrected) => {
    const id = crypto.randomUUID();
    await ownerRows(
      `INSERT INTO sessions (id, assignment_id, title, starts_at, duration_minutes, mode, place_or_link, status, scheduled_by)
       VALUES ('${id}', '50000000-0000-4000-8000-000000000001', 'Late', now() - INTERVAL '1 day', 60, 'online', 'x', 'planned', '${PM1}')`
    );
    const answer = { finish, from: "planned", nothing: true, body: finish === "held" ? "We met." : "" } as const;
    const status = `SELECT status FROM sessions WHERE id = '${id}'`;
    await save(mentor, id, answer);
    expect(await ownerRows(status)).toEqual([{ status: finish }]);
    await withUserDb(PM1, (client) => client.query(`UPDATE sessions SET status = $2 WHERE id = $1`, [id, corrected]));
    expect((await save(mentor, id, answer)).justShared).toBe(false);
    expect(await ownerRows(status)).toEqual([{ status: corrected }]);
    await ownerRows(`DELETE FROM sessions WHERE id = '${id}'`);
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

  it("carries them into a new assignment of the same mentor, and offers nothing to someone who has left", async () => {
    const [before, again, session] = ["50000000-0000-4000-8000-000000000001", crypto.randomUUID(), crypto.randomUUID()];
    const open = await withUserDb(PM1, (client) => listUnfinished(client, UPCOMING));
    await ownerRows(`UPDATE mentor_assignments SET status = 'ended' WHERE id = '${before}'`);
    await ownerRows(`INSERT INTO mentor_assignments (id, startup_id, mentor_id, kind, starts_on, ends_on, status)
                     VALUES ('${again}', '${KAVERI}', '${SUNITA}', 'anchor', CURRENT_DATE, CURRENT_DATE + 200, 'active')`);
    await ownerRows(`INSERT INTO sessions (id, assignment_id, title, starts_at, duration_minutes, mode, place_or_link, status, scheduled_by)
                     VALUES ('${session}', '${again}', 'Renewed', now() + INTERVAL '9 days', 60, 'online', 'x', 'planned', '${PM1}')`);
    await withUserDb(PM1, async (client) => {
      expect(open.length).toBeGreaterThan(0);
      expect((await listUnfinished(client, session)).map((a) => a.id)).toEqual(expect.arrayContaining(open.map((a) => a.id)));
      const owners = async (assignment: string) => (await listParticipants(client, assignment)).map((p) => p.id);
      expect(await owners(again)).toContain(SUNITA);
      expect(await owners(before)).not.toContain(SUNITA);
      expect(await owners(before)).toContain(FARHAN);
    });
    // The mentor sees the same list as everyone else, and can finish what is theirs.
    await withUserDb(SUNITA, async (client) => {
      expect((await listUnfinished(client, session)).map((a) => a.id)).toEqual(expect.arrayContaining(open.map((a) => a.id)));
      const own = open.find((action) => action.ownerId === SUNITA);
      expect((await client.query(`UPDATE next_actions SET done_at = now() WHERE id = $1`, [own?.id])).rowCount).toBe(1);
    });
    // One just finished stays in the list, crossed out, and is gone the next day.
    const own = open.find((action) => action.ownerId === SUNITA);
    const shown = () => withUserDb(SUNITA, async (client) => (await listUnfinished(client, session)).find((action) => action.id === own?.id)?.done);
    expect(await shown()).toBe(true);
    await ownerRows(`UPDATE next_actions SET done_at = now() - INTERVAL '13 hours' WHERE id = '${own?.id}'`);
    expect(await shown()).toBeUndefined();
  });
});

describe("how each startup is going", () => {
  it("agrees with the number beside it, and measures the anchor mentor only", async () => {
    const DECCAN = "30000000-0000-4000-8000-000000000003";
    const add = (assignment: string, status: string, ago: string) =>
      ownerRows(`INSERT INTO sessions (assignment_id, title, starts_at, duration_minutes, mode, place_or_link, status, scheduled_by)
                 VALUES ('${assignment}', 'Summary', now() - INTERVAL '${ago}', 60, 'online', 'x', '${status}', '${PM2}')`);
    const deccan = async () => {
      const row = (await withUserDb(PM2, (client) => listStartupSummaries(client, istDay().slice(0, 7)))).find((s) => s.id === DECCAN);
      return row && { number: row.planned, says: howItIsGoing(row, en).text };
    };
    await ownerRows(`DELETE FROM sessions WHERE assignment_id IN (SELECT id FROM mentor_assignments WHERE startup_id = '${DECCAN}')`);
    const specialist = crypto.randomUUID();
    await ownerRows(`INSERT INTO mentor_assignments (id, startup_id, mentor_id, kind, starts_on, ends_on, status)
                     VALUES ('${specialist}', '${DECCAN}', '${MEERA}', 'specialist', CURRENT_DATE - 5, CURRENT_DATE + 26, 'active')`);
    await add(specialist, "held", "90 minutes");
    expect((await deccan())?.says).toBe("No session with the anchor mentor this month");
    // Over, and nobody has said yet whether it happened.
    await add("50000000-0000-4000-8000-000000000003", "planned", "70 minutes");
    expect((await deccan())?.says).toBe("One more session needed this month");
    await ownerRows(`UPDATE mentor_assignments SET status = 'ended' WHERE startup_id = '${DECCAN}' AND kind = 'anchor'`);
    expect((await deccan())?.says).toBe("No anchor mentor yet");
  });
});
