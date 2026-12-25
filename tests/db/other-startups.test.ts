import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { closeDbPools, withUserDb } from "@/lib/db";

// The access matrix shows what each role may do with records of its own. This shows that nobody reaches anyone else's.
const person = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const startup = (n: number) => `30000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const REACH: ReadonlyArray<readonly [string, number, number[]]> = [
  ["Rohan, a portfolio manager", 2, [1, 2]],
  ["Priya, a portfolio manager", 3, [3, 4, 5]],
  ["Sunita, an anchor mentor", 11, [1, 2]],
  ["Vikram, an anchor mentor", 12, [3, 4, 5]],
  ["Meera, a specialist", 13, [1]],
  ["Devendra, whose work has ended", 14, []],
  ["Farhan, a founder", 21, [1]],
  ["Nikhil, a founder", 23, [2]],
  ["Aarti, a founder", 24, [3]],
];

const OF_SESSION = "(SELECT ma.startup_id FROM sessions s JOIN mentor_assignments ma ON ma.id = s.assignment_id WHERE s.id = t.session_id)";
/** How a record belongs to a startup, and which ones a person keeps although the startup is not theirs. */
const TABLES: Record<string, { startup: string; own?: string }> = {
  startups: { startup: "t.id" },
  startup_finances: { startup: "t.startup_id" },
  startup_members: { startup: "t.startup_id" },
  startup_stage_history: { startup: "t.startup_id" },
  // An invited specialist may read their invitation and the need behind it.
  specialist_requests: {
    startup: "t.startup_id",
    own: "EXISTS (SELECT 1 FROM mentor_assignments ma WHERE ma.specialist_request_id = t.id AND ma.mentor_id = $1)",
  },
  mentor_assignments: { startup: "t.startup_id", own: "t.mentor_id = $1" },
  sessions: { startup: "(SELECT ma.startup_id FROM mentor_assignments ma WHERE ma.id = t.assignment_id)" },
  session_changes: { startup: OF_SESSION },
  // For 30 days after the work ends, a mentor may read what they wrote.
  session_notes: { startup: OF_SESSION, own: "t.author_id = $1" },
  session_note_conflicts: { startup: OF_SESSION },
  next_actions: { startup: OF_SESSION },
  reminders: { startup: OF_SESSION },
};

const owner = new Client({ connectionString: process.env.DATABASE_ADMIN_URL });

beforeAll(async () => {
  await owner.connect();
  // One of everything for every session and startup, so that there is something to be refused.
  await owner.query(`
    INSERT INTO session_notes (session_id, body, author_id) SELECT id, 'Words', scheduled_by FROM sessions ON CONFLICT DO NOTHING;
    INSERT INTO session_note_conflicts (session_id, body, author_id, base_version) SELECT id, 'Other words', scheduled_by, 1 FROM sessions;
    INSERT INTO next_actions (session_id, action, owner_id, due_on) SELECT id, 'Do it', scheduled_by, CURRENT_DATE FROM sessions;
    INSERT INTO reminders (session_id, recipient_id, kind) SELECT id, scheduled_by, 'nudge:test' FROM sessions;
    INSERT INTO session_changes (session_id, old_starts_at, new_starts_at, changed_by, reason) SELECT id, starts_at, starts_at, scheduled_by, 'Test' FROM sessions;
    INSERT INTO startup_stage_history (startup_id, to_stage, changed_by) SELECT id, stage, '${person(1)}' FROM startups;
    INSERT INTO specialist_requests (startup_id, need, requested_by) SELECT id, 'Help', '${person(1)}' FROM startups;
  `);
});
afterAll(async () => {
  await owner.end();
  await closeDbPools();
});

describe("records of other startups", () => {
  it.each(REACH)("are out of reach for %s", async (_name, n, reach) => {
    const who = person(n);
    for (const [table, { startup: of, own }] of Object.entries(TABLES)) {
      const { rows: outside } = await owner.query<{ id: string; copy: object }>(
        `SELECT t.id, to_jsonb(t) AS copy FROM ${table} t
         WHERE NOT (${of} = ANY($2::uuid[])) ${own ? `AND NOT (${own})` : "AND $1::uuid IS NOT NULL"}`,
        [who, reach.map(startup)]
      );
      expect(outside.length, `something to refuse in ${table}`).toBeGreaterThan(0);
      const ids = [outside.map((row) => row.id)];
      for (const sql of [
        `SELECT id FROM ${table} WHERE id = ANY($1)`,
        `UPDATE ${table} SET updated_at = now() WHERE id = ANY($1) RETURNING id`,
        `DELETE FROM ${table} WHERE id = ANY($1) RETURNING id`,
      ]) {
        expect((await withUserDb(who, (client) => client.query(sql, ids))).rows, sql).toEqual([]);
      }
      const added = withUserDb(who, (client) =>
        client.query(`INSERT INTO ${table} SELECT * FROM jsonb_populate_record(NULL::${table}, $1::jsonb)`, [
          JSON.stringify({ ...outside[0]?.copy, id: crypto.randomUUID() }),
        ])
      );
      await expect(added, `adding to ${table}`).rejects.toMatchObject({ code: "42501" });
    }
    const facts = await withUserDb(who, (client) =>
      client.query(`SELECT id FROM session_facts WHERE NOT (startup_id = ANY($1::uuid[]))`, [reach.map(startup)])
    );
    expect(facts.rows).toEqual([]);
  });

  it.each(REACH.filter(([, n]) => n > 10))("and so is everyone else's email and phone for %s", async (_name, n) => {
    for (const table of ["contact_emails", "contact_phones"]) {
      const { rows } = await withUserDb(person(n), (client) =>
        client.query(`SELECT person_id FROM ${table} WHERE person_id <> $1`, [person(n)])
      );
      expect(rows, table).toEqual([]);
    }
  });
});
