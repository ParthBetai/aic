import crypto from "node:crypto";
import fs from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { listSessions } from "@/features/sessions/repo";
import { sendDueReminders } from "@/jobs/reminders";
import { closeDbPools, withUserDb } from "@/lib/db";
import { getLocalInboxDir, readLocalInbox } from "@/lib/email";
import { resetServerEnvCache } from "@/lib/env";
import { istDay } from "@/lib/format";

const person = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN = person(1);
const PM1 = person(2);
const PM2 = person(3);
const SUNITA = person(11);
const KAVERI_ANCHOR = "50000000-0000-4000-8000-000000000001";
const MORNING = new Date(`${istDay()}T09:00:00+05:30`);
const NIGHT = new Date(`${istDay()}T08:59:00+05:30`);

const owner = new Client({ connectionString: process.env.DATABASE_ADMIN_URL });
const run = (now = MORNING) => sendDueReminders(owner, now);

/** A one-hour session that ended this long ago. */
async function endedAgo(ago: string, status = "planned"): Promise<string> {
  const id = crypto.randomUUID();
  await owner.query(
    `INSERT INTO sessions (id, assignment_id, title, starts_at, duration_minutes, mode, place_or_link, status, scheduled_by)
     VALUES ($1, $2, 'Quiet title', now() - $3::interval - INTERVAL '1 hour', 60, 'in person', 'AIC Room 1', $4, $5)`,
    [id, KAVERI_ANCHOR, ago, status, PM1]
  );
  return id;
}
/** Everything that has happened moves further back. */
async function daysPass(days: number): Promise<void> {
  await owner.query(`UPDATE reminders SET sent_at = sent_at - make_interval(days => $1)`, [days]);
  await owner.query(`UPDATE sessions SET starts_at = starts_at - make_interval(days => $1)`, [days]);
}
const sentTo = async (sessionId: string): Promise<Record<string, number>> =>
  Object.fromEntries(
    (
      await owner.query<{ id: string; n: number }>(
        `SELECT recipient_id AS id, count(*)::int AS n FROM reminders WHERE session_id = $1 GROUP BY 1`,
        [sessionId]
      )
    ).rows.map((row) => [row.id, row.n])
  );

beforeAll(() => owner.connect().then(() => undefined));
beforeEach(async () => {
  await owner.query("DELETE FROM reminders");
  await owner.query("DELETE FROM sessions");
  fs.rmSync(getLocalInboxDir(), { recursive: true, force: true });
});
afterAll(async () => {
  await owner.end();
  await closeDbPools();
});

describe("wrap-up reminders", () => {
  it("start 48 hours after the session ends and not a minute before", async () => {
    const early = await endedAgo("47 hours 58 minutes");
    expect(await run()).toEqual({ reminders: 0, summaries: 0, failed: 0 });
    expect(await sentTo(early)).toEqual({});

    const late = await endedAgo("48 hours 1 minute");
    expect(await run()).toEqual({ reminders: 2, summaries: 1, failed: 0 });
    expect(await sentTo(late)).toEqual({ [SUNITA]: 1, [PM1]: 1, [ADMIN]: 1 });
  });

  it("never go twice, even when two jobs run at the same moment", async () => {
    await endedAgo("3 days");
    const second = new Client({ connectionString: process.env.DATABASE_ADMIN_URL });
    await second.connect();
    await Promise.all([run(), sendDueReminders(second, MORNING)]);
    await second.end();
    await run();
    expect(readLocalInbox()).toHaveLength(3);
  });

  it("then go to the mentor only, every three days, three more times", async () => {
    const id = await endedAgo("3 days");
    await run();
    await daysPass(2);
    expect((await run()).reminders).toBe(0);
    for (const expected of [1, 1, 1, 0, 0]) {
      await daysPass(3);
      expect(await run()).toEqual({ reminders: expected, summaries: 0, failed: 0 });
    }
    expect(await sentTo(id)).toEqual({ [SUNITA]: 4, [PM1]: 1, [ADMIN]: 1 });
  });

  it("start again for everyone once the session is moved", async () => {
    const id = await endedAgo("3 days");
    await run();
    await daysPass(5);
    // AIC confirms the time the mentor suggested, and that passes without an answer too.
    await owner.query(`UPDATE sessions SET starts_at = starts_at + INTERVAL '5 days' WHERE id = $1`, [id]);
    expect(await run()).toEqual({ reminders: 2, summaries: 1, failed: 0 });
    expect(await sentTo(id)).toEqual({ [SUNITA]: 2, [PM1]: 2, [ADMIN]: 2 });
    expect(await run()).toEqual({ reminders: 0, summaries: 0, failed: 0 });
  });

  it("stop once the wrap-up is done, and never chase a mentor who suggested a new time", async () => {
    const written = await endedAgo("3 days", "held");
    const moved = await endedAgo("3 days");
    await endedAgo("3 days", "missed");
    await owner.query(
      `INSERT INTO session_notes (session_id, body, language, nothing_to_follow_up, author_id) VALUES ($1, 'Done.', 'en', true, $2)`,
      [written, SUNITA]
    );
    await owner.query(`UPDATE sessions SET suggested_starts_at = now() + INTERVAL '2 days' WHERE id = $1`, [moved]);
    expect(await run()).toEqual({ reminders: 0, summaries: 0, failed: 0 });
    expect(await withUserDb(SUNITA, (client) => listSessions(client, "f.needs_wrap_up", [], "ASC"))).toEqual([]);
  });

  it("reach an admin as one email a day, from nine in the morning", async () => {
    await endedAgo("3 days");
    await endedAgo("4 days");
    expect((await run(NIGHT)).summaries).toBe(0);
    expect((await run()).summaries).toBe(1);
    await endedAgo("5 days");
    expect((await run()).summaries).toBe(0);
    await daysPass(1);
    expect((await run()).summaries).toBe(1);
    const toAdmin = readLocalInbox().filter((email) => email.to === "admin@aic.test.invalid");
    expect(toAdmin.map((email) => /last email: (\d+)/.exec(email.text)?.[1]).sort()).toEqual(["1", "2"]);
  });

  it("say that a note is due and link to it, with no startup details", async () => {
    const id = await endedAgo("3 days");
    await run();
    for (const { subject, text } of readLocalInbox()) {
      expect(`${subject} ${text}`).not.toMatch(/Kaveri|Quiet title|Sunita|Farhan/);
      expect(text).toMatch(new RegExp(`/(sessions/${id}|today)$`));
    }
  });

  it("are tried again when the mail server was never reached", async () => {
    const id = await endedAgo("3 days");
    const before = { ...process.env };
    // Nothing listens on port 1, so the connection is refused before any message leaves.
    Object.assign(process.env, { EMAIL_TRANSPORT: "smtp", SMTP_PORT: "1" });
    resetServerEnvCache();
    expect(await run()).toEqual({ reminders: 0, summaries: 0, failed: 3 });
    expect(await sentTo(id)).toEqual({});
    process.env = before;
    resetServerEnvCache();
    expect(await run()).toEqual({ reminders: 2, summaries: 1, failed: 0 });
  });
});

describe("a nudge", () => {
  const nudge = (who: string, sessionId: string, kind: string) =>
    withUserDb(who, (client) =>
      client.query(`INSERT INTO reminders (session_id, recipient_id, kind) VALUES ($1, $2, $3)`, [sessionId, SUNITA, kind])
    );

  it("comes only from someone who looks after the session, and cannot pass as a timed reminder", async () => {
    const id = await endedAgo("3 days");
    await expect(nudge(PM1, id, "notes:1")).rejects.toThrow(/row-level security/);
    await expect(nudge(PM2, id, "nudge:2026-12-23")).rejects.toThrow(/row-level security/);
    await expect(nudge(SUNITA, id, "nudge:2026-12-23")).rejects.toThrow(/row-level security/);
    await nudge(PM1, id, "nudge:2026-12-23");
    await expect(nudge(PM1, id, "nudge:2026-12-23")).rejects.toThrow(/duplicate/);
    expect((await run()).reminders).toBe(2);
  });
});
