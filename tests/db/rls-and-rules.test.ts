import { describe, expect, it, beforeAll } from "vitest";
import { Client } from "pg";
import { execSync } from "node:child_process";

const ADMIN_URL =
  process.env.DATABASE_ADMIN_URL ??
  "postgres://aic_owner:local_dev_owner_change_me@127.0.0.1:5432/aic_workspace";
const APP_URL =
  process.env.DATABASE_URL ??
  "postgres://aic_app:local_dev_app_change_me@127.0.0.1:5432/aic_workspace";

const IDS = {
  admin: "10000000-0000-4000-8000-000000000001",
  pm1: "10000000-0000-4000-8000-000000000002",
  pm2: "10000000-0000-4000-8000-000000000003",
  mentorAnchorA: "10000000-0000-4000-8000-000000000011",
  mentorAnchorB: "10000000-0000-4000-8000-000000000012",
  mentorSpec: "10000000-0000-4000-8000-000000000013",
  mentorEnded10d: "10000000-0000-4000-8000-000000000014",
  mentorEnded45d: "10000000-0000-4000-8000-000000000015",
  founder1a: "10000000-0000-4000-8000-000000000021",
  founder1b: "10000000-0000-4000-8000-000000000022",
  founder2a: "10000000-0000-4000-8000-000000000023",
  cohort1: "20000000-0000-4000-8000-000000000001",
  startup1: "30000000-0000-4000-8000-000000000001",
  startup2: "30000000-0000-4000-8000-000000000002",
  startup3: "30000000-0000-4000-8000-000000000003",
  sr1: "40000000-0000-4000-8000-000000000001",
  sr2: "40000000-0000-4000-8000-000000000002",
  sr3: "40000000-0000-4000-8000-000000000003",
  assignA1: "50000000-0000-4000-8000-000000000001",
  assignSpecInv: "50000000-0000-4000-8000-000000000007",
  sesHeld: "60000000-0000-4000-8000-000000000001",
  sesEnd10: "60000000-0000-4000-8000-000000000007",
  sesS3: "60000000-0000-4000-8000-000000000009",
  sesSpec: "60000000-0000-4000-8000-000000000010",
  actionF1a: "62000000-0000-4000-8000-000000000001",
  actionMentorA: "62000000-0000-4000-8000-000000000002",
  auditSeed: "93000000-0000-4000-8000-000000000001",
};

async function expectQueryRejected(
  client: Client,
  sql: string,
  values: ReadonlyArray<unknown>,
  pattern: RegExp
): Promise<void> {
  await client.query("SAVEPOINT sp_reject");
  let errorMessage = "";
  try {
    await client.query(sql, [...values]);
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : String(err);
  } finally {
    await client.query("ROLLBACK TO SAVEPOINT sp_reject");
    await client.query("RELEASE SAVEPOINT sp_reject");
  }
  expect(errorMessage).toMatch(pattern);
}

async function asUser<T>(userId: string | null, fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: APP_URL });
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId ?? ""]);
    const result = await fn(client);
    await client.query("ROLLBACK");
    return result;
  } finally {
    await client.end();
  }
}

async function asAdminOwner<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: ADMIN_URL });
  await client.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("ROLLBACK");
    return result;
  } finally {
    await client.end();
  }
}

describe("RLS, field triggers, and business rules", () => {
  beforeAll(() => {
    execSync("npx.cmd tsx db/scripts/migrate.ts", {
      env: { ...process.env, DATABASE_ADMIN_URL: ADMIN_URL },
      stdio: "pipe",
    });
    execSync("npx.cmd tsx db/scripts/seed.ts", {
      env: { ...process.env, DATABASE_ADMIN_URL: ADMIN_URL },
      stdio: "pipe",
    });
  });

  it("denies unauthenticated users every domain table except public notices", async () => {
    await asUser(null, async (c) => {
      const notices = await c.query("SELECT count(*)::int AS n FROM notices");
      expect(notices.rows[0]?.n).toBeGreaterThanOrEqual(2);

      for (const tbl of [
        "profiles",
        "contact_emails",
        "contact_phones",
        "cohorts",
        "startups",
        "startup_finances",
        "startup_members",
        "startup_stage_history",
        "mentor_profiles",
        "mentor_availability",
        "specialist_requests",
        "mentor_assignments",
        "sessions",
        "session_changes",
        "session_notes",
        "session_note_conflicts",
        "next_actions",
        "reminders",
        "report_notes",
        "consents",
        "data_requests",
        "audit_log",
        "invitations",
        "retention_rules",
        "retention_runs",
        "auth_sessions",
      ]) {
        const res = await c.query(`SELECT count(*)::int AS n FROM ${tbl}`);
        expect(res.rows[0]?.n, `unauthenticated read of ${tbl}`).toBe(0);
      }
    });
  });

  it("blocks aic_app from touching internal auth tables even directly", async () => {
    await asUser(IDS.admin, async (c) => {
      for (const tbl of ["auth_otp_codes", "auth_mfa", "auth_rate_limits"]) {
        await expectQueryRejected(c, `SELECT * FROM ${tbl}`, [], /permission denied/);
      }
    });
  });

  it("allows admin to read all startups, finances, emails, phones, audit_log, and retention_rules", async () => {
    await asUser(IDS.admin, async (c) => {
      expect((await c.query("SELECT count(*)::int AS n FROM startups")).rows[0]?.n).toBe(5);
      expect((await c.query("SELECT count(*)::int AS n FROM startup_finances")).rows[0]?.n).toBe(5);
      expect((await c.query("SELECT count(*)::int AS n FROM contact_emails")).rows[0]?.n).toBe(14);
      expect((await c.query("SELECT count(*)::int AS n FROM contact_phones")).rows[0]?.n).toBe(4);
      expect((await c.query("SELECT count(*)::int AS n FROM audit_log")).rows[0]?.n).toBeGreaterThanOrEqual(1);
      expect((await c.query("SELECT count(*)::int AS n FROM retention_rules")).rows[0]?.n).toBe(5);
    });
  });

  it("scopes portfolio manager strictly to startups they manage and consented phones", async () => {
    await asUser(IDS.pm1, async (c) => {
      const startups = await c.query<{ id: string }>("SELECT id FROM startups ORDER BY id");
      expect(startups.rows.map((r) => r.id)).toEqual([IDS.startup1, IDS.startup2]);

      const finances = await c.query<{ startup_id: string }>(
        "SELECT startup_id FROM startup_finances ORDER BY startup_id"
      );
      expect(finances.rows.map((r) => r.startup_id)).toEqual([IDS.startup1, IDS.startup2]);

      // Cannot read other PM's emails or anyone else's email.
      const emails = await c.query<{ person_id: string }>("SELECT person_id FROM contact_emails");
      expect(emails.rows.map((r) => r.person_id)).toEqual([IDS.pm1]);

      // Can read phones ONLY for managed people with phone_reminders consent (f_1a and mentor_a).
      const phones = await c.query<{ person_id: string }>(
        "SELECT person_id FROM contact_phones ORDER BY person_id"
      );
      expect(phones.rows.map((r) => r.person_id)).toEqual([IDS.mentorAnchorA, IDS.founder1a]);

      // Can view all mentor profiles.
      expect((await c.query("SELECT count(*)::int AS n FROM mentor_profiles")).rows[0]?.n).toBe(5);

      // Cannot view audit_log, invitations, or retention_rules.
      expect((await c.query("SELECT count(*)::int AS n FROM audit_log")).rows[0]?.n).toBe(0);
      expect((await c.query("SELECT count(*)::int AS n FROM invitations")).rows[0]?.n).toBe(0);
      expect((await c.query("SELECT count(*)::int AS n FROM retention_rules")).rows[0]?.n).toBe(0);

      // Cannot reassign portfolio_manager_id on managed startup.
      await expectQueryRejected(
        c,
        "UPDATE startups SET portfolio_manager_id = $1 WHERE id = $2",
        [IDS.pm2, IDS.startup1],
        /portfolio manager/
      );

      // Cannot approve a specialist request (PM2's startup -> 0 rows, PM1's startup -> trigger error).
      const updOther = await c.query(
        "UPDATE specialist_requests SET status = 'approved' WHERE id = $1",
        [IDS.sr3]
      );
      expect(updOther.rowCount).toBe(0);
      await expectQueryRejected(
        c,
        "UPDATE specialist_requests SET status = 'approved' WHERE id = $1",
        [IDS.sr1],
        /cannot approve or decline/
      );

      // Cannot insert a startup or create an anchor assignment.
      await expectQueryRejected(
        c,
        "INSERT INTO startups (name, cohort_id, stage, vertical, product_status, portfolio_manager_id) VALUES ('Sneaky', $1, 'incubation', 'Emerging Tech', 'prototype', $2)",
        [IDS.cohort1, IDS.pm1],
        /row-level security/
      );
    });
  });

  it("enforces anchor vs specialist finance isolation and founder contact privacy", async () => {
    await asUser(IDS.mentorAnchorA, async (c) => {
      const startups = await c.query<{ id: string }>("SELECT id FROM startups ORDER BY id");
      expect(startups.rows.map((r) => r.id)).toEqual([IDS.startup1, IDS.startup2]);
      const finances = await c.query<{ startup_id: string }>(
        "SELECT startup_id FROM startup_finances ORDER BY startup_id"
      );
      expect(finances.rows.map((r) => r.startup_id)).toEqual([IDS.startup1, IDS.startup2]);

      // Cannot see other mentors' sessions (specialist session or PM2 session).
      const ses = await c.query<{ id: string }>("SELECT id FROM sessions");
      expect(ses.rows.map((r) => r.id)).not.toContain(IDS.sesSpec);
      expect(ses.rows.map((r) => r.id)).not.toContain(IDS.sesS3);

      // Cannot reschedule or rename a session.
      await expectQueryRejected(
        c,
        "UPDATE sessions SET title = 'Hijacked' WHERE id = $1",
        [IDS.sesHeld],
        /only record whether a session happened/
      );

      // Can update status to held/missed.
      const upd = await c.query("UPDATE sessions SET status = 'held' WHERE id = $1", [IDS.sesHeld]);
      expect(upd.rowCount).toBe(1);
    });

    // Specialist mentor NEVER sees startup_finances, even after accepting invite!
    await asUser(IDS.mentorSpec, async (c) => {
      const startups = await c.query<{ id: string }>("SELECT id FROM startups");
      expect(startups.rows.map((r) => r.id)).toEqual([IDS.startup1]);
      expect((await c.query("SELECT count(*)::int AS n FROM startup_finances")).rows[0]?.n).toBe(0);
      await expectQueryRejected(
        c,
        "INSERT INTO startup_finances (startup_id, financial_year, annual_revenue_inr) VALUES ($1, '2026-27', 10)",
        [IDS.startup1],
        /row-level security/
      );
      const srs = await c.query<{ id: string }>("SELECT id FROM specialist_requests ORDER BY id");
      expect(srs.rows.map((r) => r.id)).toEqual([IDS.sr1, IDS.sr2]);

      const acc = await c.query("UPDATE mentor_assignments SET status = 'active' WHERE id = $1", [
        IDS.assignSpecInv,
      ]);
      expect(acc.rowCount).toBe(1);
      expect((await c.query("SELECT count(*)::int AS n FROM startup_finances")).rows[0]?.n).toBe(0);
    });
  });

  it("revokes startup record at once when assignment ends, while keeping authored notes for 30 days only", async () => {
    await asUser(IDS.mentorEnded10d, async (c) => {
      expect((await c.query("SELECT count(*)::int AS n FROM startups")).rows[0]?.n).toBe(0);
      expect((await c.query("SELECT count(*)::int AS n FROM startup_finances")).rows[0]?.n).toBe(0);
      expect((await c.query("SELECT count(*)::int AS n FROM sessions")).rows[0]?.n).toBe(0);
      const notes = await c.query<{ session_id: string }>("SELECT session_id FROM session_notes");
      expect(notes.rows.map((r) => r.session_id)).toEqual([IDS.sesEnd10]);
    });

    await asUser(IDS.mentorEnded45d, async (c) => {
      expect((await c.query("SELECT count(*)::int AS n FROM startups")).rows[0]?.n).toBe(0);
      expect((await c.query("SELECT count(*)::int AS n FROM session_notes")).rows[0]?.n).toBe(0);
      expect((await c.query("SELECT count(*)::int AS n FROM sessions")).rows[0]?.n).toBe(0);
    });

    await asAdminOwner(async (owner) => {
      await owner.query("UPDATE mentor_assignments SET status = 'ended' WHERE id = $1", [IDS.assignA1]);
      await owner.query("SET LOCAL ROLE aic_app");
      await owner.query("SELECT set_config('app.user_id', $1, true)", [IDS.mentorAnchorA]);
      const startups = await owner.query<{ id: string }>("SELECT id FROM startups");
      expect(startups.rows.map((r) => r.id)).toEqual([IDS.startup2]);
      const fin = await owner.query<{ startup_id: string }>("SELECT startup_id FROM startup_finances");
      expect(fin.rows.map((r) => r.startup_id)).toEqual([IDS.startup2]);
    });
  });

  it("enforces founder strict isolation, zero mentor contact leakage, and field-level edit triggers", async () => {
    await asUser(IDS.founder1a, async (c) => {
      const startups = await c.query<{ id: string }>("SELECT id FROM startups");
      expect(startups.rows.map((r) => r.id)).toEqual([IDS.startup1]);

      const ok = await c.query(
        "UPDATE startups SET synopsis = 'Updated synopsis', product_status = 'prototype' WHERE id = $1",
        [IDS.startup1]
      );
      expect(ok.rowCount).toBe(1);

      await expectQueryRejected(
        c,
        "UPDATE startups SET stage = 'acceleration' WHERE id = $1",
        [IDS.startup1],
        /synopsis and product status/
      );
      await expectQueryRejected(
        c,
        "UPDATE startups SET vertical = 'Social Business' WHERE id = $1",
        [IDS.startup1],
        /synopsis and product status/
      );

      const finOk = await c.query(
        "UPDATE startup_finances SET annual_revenue_inr = 1300000 WHERE startup_id = $1",
        [IDS.startup1]
      );
      expect(finOk.rowCount).toBe(1);
      const finOther = await c.query(
        "UPDATE startup_finances SET annual_revenue_inr = 1 WHERE startup_id = $1",
        [IDS.startup2]
      );
      expect(finOther.rowCount).toBe(0);

      // NEVER receives mentor email or phone.
      const emails = await c.query<{ person_id: string }>("SELECT person_id FROM contact_emails");
      expect(emails.rows.map((r) => r.person_id)).toEqual([IDS.founder1a]);
      const phones = await c.query<{ person_id: string }>("SELECT person_id FROM contact_phones");
      expect(phones.rows.map((r) => r.person_id)).toEqual([IDS.founder1a]);

      // Can see active assigned mentors' profiles only.
      const mps = await c.query<{ mentor_id: string }>(
        "SELECT mentor_id FROM mentor_profiles ORDER BY mentor_id"
      );
      expect(mps.rows.map((r) => r.mentor_id)).toEqual([IDS.mentorAnchorA, IDS.mentorSpec]);

      // Can mark own next_action done only.
      const markOk = await c.query("UPDATE next_actions SET done_at = now() WHERE id = $1", [
        IDS.actionF1a,
      ]);
      expect(markOk.rowCount).toBe(1);
      await expectQueryRejected(
        c,
        "UPDATE next_actions SET action = 'Changed' WHERE id = $1",
        [IDS.actionF1a],
        /only mark their own actions done/
      );
      const markMentor = await c.query("UPDATE next_actions SET done_at = now() WHERE id = $1", [
        IDS.actionMentorA,
      ]);
      expect(markMentor.rowCount).toBe(0);

      // Cannot alter own role or adult_confirmed_at.
      await expectQueryRejected(
        c,
        "UPDATE profiles SET role = 'admin' WHERE id = $1",
        [IDS.founder1a],
        /Only an admin/
      );

      // Cannot read, modify, or delete audit_log.
      expect((await c.query("SELECT count(*)::int AS n FROM audit_log")).rows[0]?.n).toBe(0);
      await expectQueryRejected(
        c,
        "DELETE FROM audit_log WHERE id = $1",
        [IDS.auditSeed],
        /permission denied/
      );
      await expectQueryRejected(
        c,
        "UPDATE audit_log SET action = 'tampered' WHERE id = $1",
        [IDS.auditSeed],
        /permission denied/
      );
    });
  });

  it("blocks a 4th anchor startup, requires override outside 6-8 months, and revokes sessions on role change/close", async () => {
    await asAdminOwner(async (owner) => {
      await expectQueryRejected(
        owner,
        "INSERT INTO mentor_assignments (startup_id, mentor_id, kind, starts_on, ends_on, status) VALUES ($1, $2, 'anchor', '2026-10-01', '2027-05-01', 'active')",
        [IDS.startup1, IDS.mentorAnchorB],
        /anchor_limit_exceeded/
      );

      await expectQueryRejected(
        owner,
        "INSERT INTO mentor_assignments (startup_id, mentor_id, kind, starts_on, ends_on, status) VALUES ($1, $2, 'anchor', '2026-10-01', '2027-01-01', 'active')",
        [IDS.startup3, IDS.mentorAnchorA],
        /anchor_duration_requires_override/
      );

      const ok = await owner.query(
        "INSERT INTO mentor_assignments (startup_id, mentor_id, kind, starts_on, ends_on, status, override_reason) VALUES ($1, $2, 'anchor', '2026-10-01', '2027-01-01', 'active', 'Short interim cover approved by AIC lead')",
        [IDS.startup3, IDS.mentorAnchorA]
      );
      expect(ok.rowCount).toBe(1);

      await expectQueryRejected(
        owner,
        "INSERT INTO sessions (assignment_id, title, starts_at, duration_minutes, mode, place_or_link, scheduled_by) VALUES ($1, 'Invalid', now() + INTERVAL '2 days', 60, 'online', 'https://meet.example.invalid/x', $2)",
        [IDS.assignSpecInv, IDS.pm1],
        /session_requires_active_assignment/
      );

      // Role change revokes active sessions immediately.
      await owner.query(
        "INSERT INTO auth_sessions (person_id, token_hash, expires_at) VALUES ($1, 'hash-role-test', now() + INTERVAL '12 hours')",
        [IDS.founder2a]
      );
      await owner.query("UPDATE profiles SET role = 'mentor' WHERE id = $1", [IDS.founder2a]);
      const rev = await owner.query<{ revoked_at: string | null }>(
        "SELECT revoked_at FROM auth_sessions WHERE token_hash = 'hash-role-test'"
      );
      expect(rev.rows[0]?.revoked_at).not.toBeNull();

      // Closing account revokes sessions and drops all RLS access immediately.
      await owner.query(
        "INSERT INTO auth_sessions (person_id, token_hash, expires_at) VALUES ($1, 'hash-close-test', now() + INTERVAL '12 hours')",
        [IDS.founder1b]
      );
      await owner.query("UPDATE profiles SET status = 'closed', closed_at = now() WHERE id = $1", [
        IDS.founder1b,
      ]);
      const revClose = await owner.query<{ revoked_at: string | null }>(
        "SELECT revoked_at FROM auth_sessions WHERE token_hash = 'hash-close-test'"
      );
      expect(revClose.rows[0]?.revoked_at).not.toBeNull();

      await owner.query("SET LOCAL ROLE aic_app");
      await owner.query("SELECT set_config('app.user_id', $1, true)", [IDS.founder1b]);
      expect((await owner.query("SELECT count(*)::int AS n FROM startups")).rows[0]?.n).toBe(0);
    });

    await asAdminOwner(async (owner) => {
      await expectQueryRejected(
        owner,
        "INSERT INTO profiles (full_name, role, status, language, adult_confirmed_at) VALUES ('Underage Test', 'founder', 'active', 'en', NULL)",
        [],
        /profiles_active_requires_adult/
      );
    });
  });

  it("refuses deleting or updating audit_log even for admin via aic_app", async () => {
    await asUser(IDS.admin, async (c) => {
      await expectQueryRejected(
        c,
        "UPDATE audit_log SET action = 'x' WHERE id = $1",
        [IDS.auditSeed],
        /permission denied/
      );
      await expectQueryRejected(
        c,
        "DELETE FROM audit_log WHERE id = $1",
        [IDS.auditSeed],
        /permission denied/
      );
    });
  });

  it("fails the RLS policy guard when a table lacks RLS or policies", async () => {
    const owner = new Client({ connectionString: ADMIN_URL });
    await owner.connect();
    try {
      await owner.query(
        `CREATE TABLE public.rls_probe_unprotected (id uuid PRIMARY KEY DEFAULT gen_random_uuid())`
      );
      let failed = false;
      try {
        execSync("npx.cmd tsx db/scripts/check-rls.ts", {
          env: { ...process.env, DATABASE_ADMIN_URL: ADMIN_URL },
          stdio: "pipe",
        });
      } catch {
        failed = true;
      }
      expect(failed).toBe(true);
    } finally {
      await owner.query(`DROP TABLE IF EXISTS public.rls_probe_unprotected`);
      await owner.end();
    }
  });
});
