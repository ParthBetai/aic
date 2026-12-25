import { describe, expect, it } from "vitest";
import { Client } from "pg";
import { testDbUrls } from "../support/test-db";

const urls = testDbUrls(`aic_test_w${process.env.VITEST_POOL_ID ?? "1"}`);
const ADMIN = "10000000-0000-4000-8000-000000000001";
const PM1 = "10000000-0000-4000-8000-000000000002";
const PM2 = "10000000-0000-4000-8000-000000000003";
const SUNITA = "10000000-0000-4000-8000-000000000011";
const VIKRAM = "10000000-0000-4000-8000-000000000012";
const FARHAN = "10000000-0000-4000-8000-000000000021";
const KAVERI = "30000000-0000-4000-8000-000000000001";
const SUNITA_KAVERI = "50000000-0000-4000-8000-000000000001";
const HELD = "60000000-0000-4000-8000-000000000001";
const CANCELLED = "60000000-0000-4000-8000-000000000003";
const NEEDS_UPDATE = "60000000-0000-4000-8000-000000000004";
const HELD_NO_NOTES = "60000000-0000-4000-8000-000000000005";
const UPCOMING = "60000000-0000-4000-8000-000000000006";
const DECCAN_UPCOMING = "60000000-0000-4000-8000-000000000009";

/** Runs as the owner for fixtures, then as one person under row level security, and leaves nothing behind. */
async function scenario(
  fixtures: string[],
  personId: string,
  fn: (query: (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>) => Promise<void>
): Promise<void> {
  const client = new Client({ connectionString: urls.owner });
  await client.connect();
  try {
    await client.query("BEGIN");
    for (const sql of fixtures) await client.query(sql);
    await client.query("SET LOCAL ROLE aic_app");
    await client.query("SELECT set_config('app.user_id', $1, true)", [personId]);
    await fn(async (sql, params = []) => {
      await client.query("SAVEPOINT s");
      try {
        return (await client.query(sql, params)).rows;
      } catch (err) {
        await client.query("ROLLBACK TO SAVEPOINT s");
        throw err;
      }
    });
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
}

describe("mentoring rules held by the database", () => {
  it("ends access when the last day passes, even if nobody pressed End", async () => {
    const expireOn = (days: number) => [
      `UPDATE mentor_assignments SET override_reason = 'test', starts_on = CURRENT_DATE - 200,
         ends_on = CURRENT_DATE - ${days} WHERE id = '${SUNITA_KAVERI}'`,
    ];
    await scenario(expireOn(2), SUNITA, async (query) => {
      for (const sql of [
        `SELECT id FROM startups WHERE id = '${KAVERI}'`,
        `SELECT id FROM startup_finances WHERE startup_id = '${KAVERI}'`,
        `SELECT id FROM session_facts WHERE startup_id = '${KAVERI}'`,
        `UPDATE session_notes SET body = 'late' WHERE session_id = '${HELD}' RETURNING id`,
      ]) {
        expect(await query(sql), sql).toEqual([]);
      }
      expect(await query(`SELECT id FROM session_notes WHERE session_id = $1`, [HELD])).toHaveLength(1);
    });
    await scenario(expireOn(32), SUNITA, async (query) => {
      expect(await query(`SELECT id FROM session_notes WHERE session_id = $1`, [HELD])).toEqual([]);
    });
  });

  it("counts six to eight months with the last day in", async () => {
    await scenario([], ADMIN, async (query) => {
      const last = (day: string) =>
        query(`UPDATE mentor_assignments SET starts_on = '2027-01-01', ends_on = $2, override_reason = NULL WHERE id = $1 RETURNING id`, [
          SUNITA_KAVERI,
          day,
        ]);
      expect(await last("2027-06-30")).toHaveLength(1);
      expect(await last("2027-08-31")).toHaveLength(1);
      await expect(last("2027-06-29")).rejects.toThrow(/anchor_duration_requires_override/);
      await expect(last("2027-09-01")).rejects.toThrow(/anchor_duration_requires_override/);
    });
  });

  it("closes a phone number and a request on the last day, even if nobody pressed End", async () => {
    const [MEERA, ANCHOR, HELP] = ["10000000-0000-4000-8000-000000000013", SUNITA_KAVERI, "50000000-0000-4000-8000-000000000006"];
    const agreed = `INSERT INTO consents (person_id, purpose, notice_version, choice) VALUES ('${SUNITA}', 'phone_reminders', '1.0-draft', 'granted')`;
    const over = `UPDATE mentor_assignments SET override_reason = 'test', starts_on = CURRENT_DATE - 200, ends_on = CURRENT_DATE - 2
                  WHERE id IN ('${ANCHOR}', '50000000-0000-4000-8000-000000000002', '${HELP}')`;
    const phone = `SELECT phone FROM contact_phones WHERE person_id = '${SUNITA}'`;
    const need = `SELECT need FROM specialist_requests`;
    for (const [fixtures, seen] of [[[agreed], 1], [[agreed, over], 0]] as const) {
      await scenario([...fixtures], PM1, async (query) => expect(await query(phone)).toHaveLength(seen));
      // The second request is the one Meera has been invited to and has not answered.
      await scenario([...fixtures], MEERA, async (query) => expect(await query(need)).toHaveLength(seen + 1));
    }
  });

  it("keeps who wrote, planned and decided, whatever is sent", async () => {
    const refused = async (who: string, statements: string[]) =>
      scenario([], who, async (query) => {
        for (const sql of statements) await expect(query(sql), sql).rejects.toMatchObject({ code: "42501" });
      });
    const session = (columns: string, values: string) =>
      `INSERT INTO sessions (assignment_id, title, starts_at, duration_minutes, mode, place_or_link, ${columns}) VALUES ('${SUNITA_KAVERI}', 'x', now(), 60, 'online', 'x', ${values})`;
    await refused(PM1, [
      session("scheduled_by", `'${ADMIN}'`),
      session("scheduled_by, status", `'${PM1}', 'held'`),
      `UPDATE sessions SET assignment_id = '50000000-0000-4000-8000-000000000002' WHERE id = '${HELD}'`,
      `UPDATE session_notes SET author_id = '${PM1}' WHERE session_id = '${HELD}'`,
      `INSERT INTO session_notes (session_id, body, author_id) VALUES ('${NEEDS_UPDATE}', 'x', '${SUNITA}')`,
      `INSERT INTO specialist_requests (startup_id, need, requested_by, status, decided_by) VALUES ('${KAVERI}', 'x', '${PM1}', 'approved', '${ADMIN}')`,
      `INSERT INTO audit_log (actor_id, action, record_type) VALUES ('${ADMIN}', 'x', 'x')`,
      `UPDATE auth_sessions SET expires_at = '2099-01-01' WHERE person_id = '${PM1}'`,
    ]);
    await refused(SUNITA, [`UPDATE session_notes SET recorded_at = '2020-01-01' WHERE session_id = '${HELD}'`]);
    await refused(FARHAN, [`INSERT INTO data_requests (person_id, type, detail, due_on, status) VALUES ('${FARHAN}', 'export', 'x', CURRENT_DATE, 'completed')`]);
  });

  it("keeps how long a suggested time has waited when something else about the session changes", async () => {
    const waiting = [
      `UPDATE sessions SET suggested_starts_at = now() + INTERVAL '3 days' WHERE id = '${NEEDS_UPDATE}'`,
      `UPDATE sessions SET suggested_at = now() - INTERVAL '6 days' WHERE id = '${NEEDS_UPDATE}'`,
    ];
    await scenario(waiting, PM1, async (query) => {
      await query(`UPDATE sessions SET plan = 'Another plan' WHERE id = $1`, [NEEDS_UPDATE]);
      expect(await query(`SELECT suggested_at < now() - INTERVAL '5 days' AS old FROM sessions WHERE id = $1`, [NEEDS_UPDATE])).toEqual([{ old: true }]);
    });
  });

  it("lets nobody write or change another person's choices, an admin included", async () => {
    await scenario([], ADMIN, async (query) => {
      const agree = `INSERT INTO consents (person_id, purpose, notice_version, choice) VALUES ($1, 'speech_to_text', '1.0-draft', 'granted') RETURNING id`;
      expect(await query(agree, [ADMIN])).toHaveLength(1);
      await expect(query(agree, [FARHAN])).rejects.toMatchObject({ code: "42501" });
    });
  });

  it("records every move, refuses one without a reason, and never moves a finished session", async () => {
    await scenario([], PM1, async (query) => {
      const move = `UPDATE sessions SET starts_at = starts_at + INTERVAL '1 day' WHERE id = $1 RETURNING id`;
      await expect(query(move, [UPCOMING])).rejects.toThrow(/move_requires_reason/);
      await query(`SELECT set_config('app.change_reason', 'Founder is travelling', true)`);
      expect(await query(move, [UPCOMING])).toHaveLength(1);
      expect(
        await query(
          `SELECT reason, changed_by, new_starts_at - old_starts_at = INTERVAL '1 day' AS by_a_day
           FROM session_changes WHERE session_id = $1`,
          [UPCOMING]
        )
      ).toEqual([{ reason: "Founder is travelling", changed_by: PM1, by_a_day: true }]);
      await expect(query(move, [HELD])).rejects.toThrow(/session_not_planned/);
      await expect(
        query(`UPDATE sessions SET starts_at = now() + INTERVAL '2 years' WHERE id = $1`, [UPCOMING])
      ).rejects.toThrow(/session_after_assignment/);
    });
  });

  it("lets a mentor record an outcome only after the start, and never revive a cancelled session", async () => {
    await scenario([], SUNITA, async (query) => {
      const record = `UPDATE sessions SET status = 'held' WHERE id = $1 RETURNING status`;
      await expect(query(record, [UPCOMING])).rejects.toThrow(/session_not_started/);
      await expect(query(record, [CANCELLED])).rejects.toThrow(/only record whether/);
      expect(await query(record, [NEEDS_UPDATE])).toEqual([{ status: "held" }]);
      await expect(
        query(`UPDATE sessions SET starts_at = now() WHERE id = $1`, [UPCOMING])
      ).rejects.toThrow(/only record whether/);
      expect(
        await query(`UPDATE sessions SET suggested_starts_at = now() + INTERVAL '3 days' WHERE id = $1 RETURNING id`, [
          UPCOMING,
        ])
      ).toHaveLength(1);
    });
  });

  it("writes stage history by itself", async () => {
    await scenario([], PM1, async (query) => {
      await query(`UPDATE startups SET stage = 'acceleration' WHERE id = $1`, [KAVERI]);
      expect(
        await query(
          `SELECT from_stage, to_stage FROM startup_stage_history WHERE startup_id = $1 ORDER BY changed_at DESC LIMIT 1`,
          [KAVERI]
        )
      ).toEqual([{ from_stage: "incubation", to_stage: "acceleration" }]);
    });
  });

  it("reports a clash with a startup the portfolio manager cannot see, without saying which", async () => {
    const assignment = "5f000000-0000-4000-8000-000000000001";
    const fixtures = [
      `INSERT INTO mentor_assignments (id, startup_id, mentor_id, kind, starts_on, ends_on, status)
       VALUES ('${assignment}', '${KAVERI}', '${VIKRAM}', 'specialist', CURRENT_DATE, CURRENT_DATE + 30, 'active')`,
    ];
    const clash = `SELECT session_clashes($1, (SELECT now() + INTERVAL '3 days'), $2, NULL) AS who`;
    await scenario(fixtures, PM1, async (query) => {
      expect(await query(`SELECT id FROM sessions WHERE id = $1`, [DECCAN_UPCOMING])).toEqual([]);
      expect(await query(clash, [assignment, 60])).toEqual([{ who: ["mentor"] }]);
      expect(await query(`SELECT session_clashes($1, now() + INTERVAL '20 days', 60, NULL) AS who`, [assignment])).toEqual([
        { who: [] },
      ]);
      await expect(query(`SELECT * FROM session_recipients($1)`, [UPCOMING])).rejects.toThrow(/permission denied/);
    });
    await scenario(fixtures, PM2, async (query) => {
      expect(await query(clash, [assignment, 60])).toEqual([{ who: [] }]);
    });
    await scenario(fixtures, FARHAN, async (query) => {
      expect(await query(clash, [assignment, 60])).toEqual([{ who: [] }]);
    });
  });

  it("counts a past session with no answer as needing an update, and notes as overdue at 48 hours, not before", async () => {
    const endedAgo = (interval: string) => [
      `UPDATE sessions SET status = 'planned' WHERE id = '${HELD_NO_NOTES}'`,
      `UPDATE sessions SET starts_at = now() - INTERVAL '${interval}' - INTERVAL '60 minutes', duration_minutes = 60
       WHERE id = '${HELD_NO_NOTES}'`,
      `UPDATE sessions SET status = 'held' WHERE id = '${HELD_NO_NOTES}'`,
    ];
    const facts = `SELECT outcome, notes_overdue FROM session_facts WHERE id = $1`;
    await scenario(endedAgo("47 hours 59 minutes"), PM1, async (query) => {
      expect(await query(facts, [HELD_NO_NOTES])).toEqual([{ outcome: "held", notes_overdue: false }]);
      expect(await query(facts, [NEEDS_UPDATE])).toEqual([{ outcome: "needs_update", notes_overdue: false }]);
    });
    await scenario(endedAgo("48 hours"), PM1, async (query) => {
      expect(await query(facts, [HELD_NO_NOTES])).toEqual([{ outcome: "held", notes_overdue: true }]);
      expect(await query(facts, [HELD])).toEqual([{ outcome: "held", notes_overdue: false }]);
    });
  });
});
