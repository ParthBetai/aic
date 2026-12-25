import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { saveEmail } from "@/features/people/details";
import { getPerson, getKeptUntil, listChanges, listPeople, releaseWork } from "@/features/people/repo";
import { collectPersonalData, listDataRequests, listNotices } from "@/features/privacy/repo";
import { applyRetention } from "@/jobs/retention";
import { closeDbPools, withUserDb } from "@/lib/db";

const person = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ADMIN, PM1, SUNITA, DEVENDRA, FARHAN, AARTI] = [1, 2, 11, 14, 21, 24].map(person) as [string, string, string, string, string, string];
const DECCAN = "30000000-0000-4000-8000-000000000003";
const owner = new Client({ connectionString: process.env.DATABASE_ADMIN_URL });
const run = (who: string, sql: string, params: unknown[] = []) => withUserDb(who, (client) => client.query(sql, params));
const count = async (sql: string, params: unknown[] = []) =>
  (await owner.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${sql}`, params)).rows[0]?.n;

async function newPerson(role: string, status = "active"): Promise<string> {
  const id = crypto.randomUUID();
  await owner.query(
    `INSERT INTO profiles (id, full_name, role, status, adult_confirmed_at) VALUES ($1, 'Test Person', $2, $3, now())`,
    [id, role, status]
  );
  await owner.query(`INSERT INTO contact_emails (person_id, email, email_normalized) VALUES ($1, $2, $2)`, [id, `${id}@aic.test.invalid`]);
  return id;
}
const close = (id: string) => run(ADMIN, `UPDATE profiles SET status = 'closed' WHERE id = $1`, [id]);

beforeAll(() => owner.connect().then(() => undefined));
afterAll(async () => {
  await owner.end();
  await closeDbPools();
});

describe("closing an account", () => {
  it("hides the person from everyone but admins at once, and ends their part in running work", async () => {
    const seen = () => withUserDb(PM1, (client) => getPerson(client, SUNITA));
    expect((await seen())?.name).toBeTruthy();
    const request = crypto.randomUUID();
    await owner.query(
      `INSERT INTO specialist_requests (id, startup_id, need, requested_by, proposed_mentor_id, status) VALUES ($1, $2, 'Help', $3, $4, 'approved')`,
      [request, DECCAN, AARTI, SUNITA]
    );
    await owner.query(
      `INSERT INTO mentor_assignments (startup_id, mentor_id, kind, starts_on, ends_on, status, invited_at, specialist_request_id)
       VALUES ($1, $2, 'specialist', CURRENT_DATE, CURRENT_DATE + 31, 'invited', now(), $3)`,
      [DECCAN, SUNITA, request]
    );
    await withUserDb(ADMIN, async (client) => {
      await releaseWork(client, SUNITA);
      await client.query(`UPDATE profiles SET status = 'closed' WHERE id = $1`, [SUNITA]);
    });
    expect(await seen()).toBeNull();
    expect(await withUserDb(FARHAN, (client) => getPerson(client, SUNITA))).toBeNull();
    const row = await withUserDb(ADMIN, (client) => getPerson(client, SUNITA));
    expect(row).toMatchObject({ status: "closed", closedAt: expect.any(Date) as Date });
    expect(await count(`mentor_assignments WHERE mentor_id = $1 AND status IN ('active', 'invited')`, [SUNITA])).toBe(0);
    expect(await count(`auth_sessions WHERE person_id = $1 AND revoked_at IS NULL`, [SUNITA])).toBe(0);
    // What she was asked for is open again, so the founder can still take it back.
    const withdrawn = await run(AARTI, `UPDATE specialist_requests SET status = 'withdrawn' WHERE id = $1 AND proposed_mentor_id IS NULL`, [request]);
    expect(withdrawn.rowCount).toBe(1);
  });

  it("is final, and never leaves AIC without an admin", async () => {
    const other = await newPerson("mentor");
    await close(other);
    await expect(run(ADMIN, `UPDATE profiles SET status = 'active' WHERE id = $1`, [other])).rejects.toThrow(/account_closed/);
    await expect(run(ADMIN, `UPDATE profiles SET role = 'mentor' WHERE id = $1`, [ADMIN])).rejects.toThrow(/last_admin/);
    await expect(close(ADMIN)).rejects.toThrow(/last_admin/);
  });

  it("does not let two admins remove each other at the same moment", async () => {
    const second = await newPerson("admin");
    const results = await Promise.allSettled([
      close(ADMIN),
      run(second, `UPDATE profiles SET status = 'closed' WHERE id = $1`, [second]),
    ]);
    expect(await count(`profiles WHERE role = 'admin' AND status = 'active'`)).toBeGreaterThanOrEqual(1);
    expect(results.some((result) => result.status === "rejected")).toBe(true);
    await owner.query(`ALTER TABLE profiles DISABLE TRIGGER trg_profiles_account_rules`);
    await owner.query(`UPDATE profiles SET status = CASE WHEN id = $1 THEN 'active' ELSE 'closed' END, closed_at = NULL WHERE id IN ($1, $2)`, [ADMIN, second]);
    await owner.query(`ALTER TABLE profiles ENABLE TRIGGER trg_profiles_account_rules`);
  });
});

describe("a person's own data", () => {
  it("holds nothing of anyone else, and an admin's copy is complete", async () => {
    const own = JSON.stringify(await withUserDb(FARHAN, (client) => collectPersonalData(client, FARHAN)));
    expect(own).toContain("Requesting a copy of my mentoring records.");
    const other = (await withUserDb(FARHAN, (client) => collectPersonalData(client, AARTI))) as { account: unknown; email: unknown };
    expect(other).toMatchObject({ account: null, email: null, optional_uses: [], data_requests: [], notes_written: [] });
    const complete = (await withUserDb(ADMIN, (client) => collectPersonalData(client, FARHAN))) as { email: string };
    expect(complete.email).toContain("@");
    await owner.query(
      `INSERT INTO session_note_conflicts (session_id, body, author_id, base_version, resolved_at)
       VALUES ('60000000-0000-4000-8000-000000000001', 'Written offline', $1, 1, now())`,
      [SUNITA]
    );
    expect(await withUserDb(ADMIN, (client) => collectPersonalData(client, SUNITA))).toMatchObject({
      replaced_versions_of_notes: [{ body: "Written offline" }],
    });
    expect((await withUserDb(AARTI, (client) => listDataRequests(client))).filter((r) => r.personId !== AARTI)).toEqual([]);
    expect(await withUserDb(AARTI, listPeople)).not.toContainEqual(expect.objectContaining({ id: FARHAN }));
  });

  it("holds a former mentor's notes for as long as they may read them, without naming the startup", async () => {
    const own = (await withUserDb(DEVENDRA, (client) => collectPersonalData(client, DEVENDRA))) as { mentoring: unknown[]; notes_written: unknown[] };
    expect(own.mentoring).toEqual([expect.objectContaining({ startup: null, status: "ended" })]);
    expect(own.notes_written).toEqual([expect.objectContaining({ session: null, body: "Final handover completed for Kaveri discovery phase." })]);
    const kept = (who: string) => withUserDb(who, (client) => getKeptUntil(client, DEVENDRA));
    expect((await kept(DEVENDRA))?.records).toBeInstanceOf(Date);
    expect(await kept(DEVENDRA)).toMatchObject({ records: (await kept(ADMIN))?.records });
  });

  it("says until when each kind of record is kept, and lets nobody but an admin read the table behind it", async () => {
    const kept = await withUserDb(FARHAN, (client) => getKeptUntil(client, FARHAN));
    const days = ((kept?.account.getTime() ?? 0) - Date.now()) / 86_400_000;
    expect(Math.round(days)).toBe(365);
    expect(kept?.records).toBeInstanceOf(Date);
    // Someone who only planned the sessions stands in the same records.
    expect((await withUserDb(PM1, (client) => getKeptUntil(client, PM1)))?.records).toBeInstanceOf(Date);
    expect((await run(FARHAN, "SELECT 1 FROM retention_rules")).rowCount).toBe(0);
  });

  it("keeps every version of the notice", async () => {
    const add = (version: string) =>
      run(ADMIN, `INSERT INTO notices (version, language, body, published_at) VALUES ($1, 'en', 'New', now()), ($1, 'hi', 'नया', now())`, [version]);
    const before = await withUserDb(FARHAN, listNotices);
    await add("2.0-test");
    const after = await withUserDb(FARHAN, listNotices);
    expect(after.map((notice) => notice.version)).toEqual(["2.0-test", ...before.map((notice) => notice.version)]);
    await expect(add("2.0-test")).rejects.toMatchObject({ code: "23505" });
    expect((await run(ADMIN, `UPDATE notices SET body = 'Other' WHERE version = '2.0-test'`)).rowCount).toBe(0);
    expect((await run(ADMIN, `DELETE FROM notices WHERE version = '2.0-test'`)).rowCount).toBe(0);
    await expect(run(FARHAN, `INSERT INTO notices (version, language, body) VALUES ('x', 'en', 'x')`)).rejects.toMatchObject({ code: "42501" });
  });
});

describe("recent changes", () => {
  it("show an afternoon of typing as one line", async () => {
    const note = `UPDATE session_notes SET version = version + 1 WHERE session_id = '60000000-0000-4000-8000-000000000001'`;
    const lines = async () =>
      (await withUserDb(ADMIN, (client) => listChanges(client, 100))).filter((row) => row.recordType === "session_notes" && row.who === "Rohan Kulkarni");
    for (let i = 0; i < 3; i += 1) await run(PM1, note);
    expect(await lines()).toEqual([expect.objectContaining({ action: "record_updated" })]);
    expect(await count(`audit_log WHERE record_type = 'session_notes' AND actor_id = $1`, [PM1])).toBe(3);
  });
});

describe("the nightly clean-up", () => {
  const closedFor = async (days: number, role = "mentor") => {
    const id = await newPerson(role);
    await close(id);
    await owner.query(`UPDATE profiles SET closed_at = now() - make_interval(days => $2) WHERE id = $1`, [id, days]);
    return id;
  };

  it("counts without removing, removes exactly that, and finds nothing the second time", async () => {
    const [due, notYet] = [await closedFor(366), await closedFor(364)];
    const longGone = await closedFor(1096);
    await owner.query(`INSERT INTO consents (person_id, purpose, choice, notice_version) VALUES ($1, 'phone_reminders', 'granted', '1.0-draft'), ($2, 'phone_reminders', 'granted', '1.0-draft')`, [due, longGone]);
    const cohort = crypto.randomUUID();
    await owner.query(`INSERT INTO cohorts (id, name, starts_on, ends_on) VALUES ($1, 'Old cohort', CURRENT_DATE - 1500, CURRENT_DATE - 1097)`, [cohort]);
    await owner.query(
      `INSERT INTO startups (name, cohort_id, stage, vertical, product_status) VALUES ('Old startup', $1, 'incubation', 'Social Business', 'prototype')`,
      [cohort]
    );
    for (const age of [89, 91]) {
      await owner.query(
        `INSERT INTO invitations (email_normalized, token_hash, role, expires_at, created_at, invited_by)
         VALUES ($1, $2, 'mentor', now(), now() - make_interval(days => $3), $4)`,
        [`invited${age}@aic.test.invalid`, crypto.randomUUID(), age, ADMIN]
      );
    }
    await owner.query(`INSERT INTO audit_log (action, record_type, occurred_at) VALUES ('sign_in_otp', 'auth_sessions', now() - INTERVAL '366 days')`);

    const people = await count("profiles");
    const dry = await applyRetention(owner, { remove: false });
    expect(await count("startups WHERE cohort_id = $1", [cohort])).toBe(1);
    expect(dry).toMatchObject({ startups: 1, invitations: 1, accounts: 2, consents: 1, audit_log: 1 });

    expect(await applyRetention(owner, { remove: true })).toEqual(dry);
    expect(await count("profiles")).toBe(people);
    expect((await owner.query(`SELECT full_name FROM profiles WHERE id = ANY($1) ORDER BY closed_at`, [[due, notYet, longGone]])).rows).toEqual([
      { full_name: "—" }, { full_name: "—" }, { full_name: "Test Person" },
    ]);
    expect(await count("contact_emails WHERE person_id = ANY($1)", [[due, notYet, longGone]])).toBe(1);
    expect(await count("consents WHERE person_id = $1", [due])).toBe(1);
    expect(await count("invitations WHERE email_normalized = 'invited89@aic.test.invalid'")).toBe(1);
    expect((await owner.query(`SELECT kept_counts FROM cohorts WHERE id = $1`, [cohort])).rows).toEqual([
      { kept_counts: { startups: 1, planned: 0, held: 0, missed: 0 } },
    ]);

    const again = await applyRetention(owner, { remove: true });
    expect(Object.values(again).every((n) => n === 0)).toBe(true);
    const { rows } = await owner.query(`SELECT dry_run, removed_counts FROM retention_runs ORDER BY ran_at DESC LIMIT 3`);
    expect(rows.map((row: { dry_run: boolean }) => row.dry_run)).toEqual([false, false, true]);
    expect(JSON.stringify(rows)).not.toContain("Test Person");
  });

  it("erases the first address of someone whose address was corrected later", async () => {
    const id = await newPerson("mentor");
    const invited = `invitations WHERE email_normalized LIKE '%${id}@aic.test.invalid'`;
    await owner.query(
      `INSERT INTO invitations (email_normalized, token_hash, role, expires_at, accepted_at, invited_by) VALUES ($1, $1, 'mentor', now(), now(), $2)`,
      [`${id}@aic.test.invalid`, ADMIN]
    );
    await withUserDb(ADMIN, (client) => saveEmail(client, id, `new-${id}@aic.test.invalid`));
    await owner.query(`INSERT INTO data_requests (person_id, type, detail, due_on) VALUES ($1, 'correct', $2, CURRENT_DATE)`, [id, `Use new-${id}@aic.test.invalid`]);
    await close(id);
    await owner.query(`UPDATE profiles SET closed_at = now() - INTERVAL '366 days' WHERE id = $1`, [id]);
    expect(await count(invited)).toBe(1);
    await applyRetention(owner, { remove: true });
    expect(await count(invited)).toBe(0);
    expect(await count(`contact_emails WHERE person_id = $1`, [id])).toBe(0);
    expect((await owner.query(`SELECT detail FROM data_requests WHERE person_id = $1`, [id])).rows).toEqual([{ detail: "—" }]);
  });

  it("keeps everything of a kind whose period is missing", async () => {
    await closedFor(4000);
    await owner.query(`DELETE FROM retention_rules WHERE record_type = 'closed_accounts'`);
    expect(await applyRetention(owner, { remove: false })).not.toHaveProperty("accounts");
  });
});
