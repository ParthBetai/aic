import crypto from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { getRequest, isOpen, listCandidates, listInvitations, type RequestState } from "@/features/requests/repo";
import { closeDbPools, withAuthDb, withUserDb } from "@/lib/db";
import { istDay } from "@/lib/format";

const person = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ADMIN, PM1, PM2, SUNITA, VIKRAM, MEERA, AARTI] = [1, 2, 3, 11, 12, 13, 24].map(person) as [
  string, string, string, string, string, string, string,
];
const DECCAN = "30000000-0000-4000-8000-000000000003";
const owner = new Client({ connectionString: process.env.DATABASE_ADMIN_URL });
let id = "";
let invitation = "";

const run = (who: string, sql: string, params: unknown[] = []) => withUserDb(who, (client) => client.query(sql, params));
const state = async (who = PM2): Promise<RequestState | undefined> =>
  (await withUserDb(who, (client) => getRequest(client, id)))?.state;
const propose = (mentor: string) =>
  run(PM2, `UPDATE specialist_requests SET proposed_mentor_id = $2, status = 'mentor proposed' WHERE id = $1`, [id, mentor]);
async function invite(mentor: string): Promise<void> {
  invitation = crypto.randomUUID();
  await run(ADMIN, `UPDATE specialist_requests SET proposed_mentor_id = $2, status = 'approved' WHERE id = $1`, [id, mentor]);
  await run(
    ADMIN,
    `INSERT INTO mentor_assignments (id, startup_id, mentor_id, kind, starts_on, ends_on, status, invited_at, specialist_request_id)
     VALUES ($1, $2, $3, 'specialist', CURRENT_DATE - 5, CURRENT_DATE + 26, 'invited', now(), $4)`,
    [invitation, DECCAN, mentor, id]
  );
}
const answer = (mentor: string, status: string) =>
  run(mentor, `UPDATE mentor_assignments SET status = $2 WHERE id = $1`, [invitation, status]);

beforeAll(() => owner.connect().then(() => undefined));
beforeEach(async () => {
  id = crypto.randomUUID();
  await owner.query(`DELETE FROM mentor_assignments WHERE specialist_request_id IS NOT NULL`);
  await run(AARTI, `INSERT INTO specialist_requests (id, startup_id, need, requested_by) VALUES ($1, $2, 'Pilot licensing', $3)`, [id, DECCAN, AARTI]);
});
afterAll(async () => {
  await owner.end();
  await closeDbPools();
});

describe("a request for a specialist", () => {
  it("goes from the founder to a mentor who accepts, for the agreed length from that day", async () => {
    expect(await state()).toBe("choose");
    await propose(MEERA);
    expect(await state(ADMIN)).toBe("approve");
    await invite(MEERA);
    expect(await state(AARTI)).toBe("asked");
    await answer(MEERA, "active");
    expect(await state(AARTI)).toBe("accepted");
    const { rows } = await owner.query(
      `SELECT starts_on = (now() AT TIME ZONE 'Asia/Kolkata')::date AS today, ends_on - starts_on AS days FROM mentor_assignments WHERE id = $1`,
      [invitation]
    );
    expect(rows).toEqual([{ today: true, days: 31 }]);
  });

  it("says on which day the mentor accepted, and when that time is over", async () => {
    await invite(MEERA);
    await owner.query(`ALTER TABLE specialist_requests DISABLE TRIGGER trg_specialist_requests_updated_at`);
    await owner.query(`UPDATE specialist_requests SET updated_at = now() - INTERVAL '3 days' WHERE id = $1`, [id]);
    await owner.query(`ALTER TABLE specialist_requests ENABLE TRIGGER trg_specialist_requests_updated_at`);
    await answer(MEERA, "active");
    const seen = () => withUserDb(PM2, (client) => getRequest(client, id));
    expect(istDay((await seen())?.since)).toBe(istDay());
    await owner.query(`UPDATE mentor_assignments SET starts_on = '2026-05-01', ends_on = '2026-05-31' WHERE id = $1`, [invitation]);
    const after = await seen();
    expect(after?.state).toBe("finished");
    expect(istDay(after?.since)).toBe("2026-05-31");
  });

  it("ends one way when AIC changes its mind at the moment the mentor says yes", async () => {
    await invite(MEERA);
    const [change, yes] = await Promise.allSettled([
      withUserDb(PM2, async (client) => {
        await client.query(`SELECT 1 FROM specialist_requests WHERE id = $1 FOR UPDATE`, [id]);
        const request = await getRequest(client, id);
        await client.query(`SELECT pg_sleep(0.5)`);
        if (!request || !isOpen(request)) throw new Error("too late");
        await client.query(`UPDATE specialist_requests SET proposed_mentor_id = $2, status = 'mentor proposed' WHERE id = $1`, [id, SUNITA]);
      }),
      withUserDb(MEERA, async (client) => {
        await client.query(`SELECT pg_sleep(0.2)`);
        await client.query(`SELECT hold_request($1)`, [invitation]);
        await client.query(`UPDATE mentor_assignments SET status = 'active' WHERE id = $1`, [invitation]);
      }),
    ]);
    expect([change.status, yes.status]).toEqual(["fulfilled", "rejected"]);
    expect(await state()).toBe("approve");
  });

  it("cannot be closed at the moment the mentor says yes, and stays decided afterwards", async () => {
    await invite(MEERA);
    const [yes, close] = await Promise.allSettled([
      withUserDb(MEERA, async (client) => {
        await client.query(`SELECT hold_request($1)`, [invitation]);
        await client.query(`UPDATE mentor_assignments SET status = 'active' WHERE id = $1`, [invitation]);
        await client.query(`SELECT pg_sleep(0.5)`);
      }),
      withUserDb(PM2, async (client) => {
        await client.query(`SELECT pg_sleep(0.2)`);
        await client.query(`SELECT 1 FROM specialist_requests WHERE id = $1 FOR UPDATE`, [id]);
        await client.query(`UPDATE specialist_requests SET status = 'withdrawn' WHERE id = $1`, [id]);
      }),
    ]);
    expect([yes.status, close.status]).toEqual(["fulfilled", "rejected"]);
    expect(await state()).toBe("accepted");
    await owner.query(`DELETE FROM mentor_assignments WHERE specialist_request_id = $1`, [id]);
    await run(ADMIN, `UPDATE specialist_requests SET status = 'declined', decline_reason = 'No budget' WHERE id = $1`, [id]);
    await expect(propose(SUNITA)).rejects.toMatchObject({ code: "42501" });
  });

  it("lets a mentor who accepts change nothing but the answer", async () => {
    await invite(MEERA);
    const accept = `UPDATE mentor_assignments SET status = 'active', ended_at = '2099-01-01' WHERE id = $1`;
    await expect(run(MEERA, accept, [invitation])).rejects.toMatchObject({ code: "42501" });
  });

  it("comes back when the mentor says no, or says nothing for two days", async () => {
    await invite(MEERA);
    await answer(MEERA, "declined by mentor");
    expect(await state()).toBe("refused");
    await invite(SUNITA);
    await owner.query(`UPDATE mentor_assignments SET invited_at = now() - INTERVAL '47 hours' WHERE id = $1`, [invitation]);
    expect(await state()).toBe("asked");
    await owner.query(`UPDATE mentor_assignments SET invited_at = now() - INTERVAL '48 hours' WHERE id = $1`, [invitation]);
    expect(await state()).toBe("unanswered");
  });

  it("shows an invited mentor the need, stage and vertical, and nothing else until they accept", async () => {
    await invite(MEERA);
    const seen = await withUserDb(MEERA, listInvitations);
    expect(seen).toEqual([
      { id: invitation, need: "Pilot licensing", stage: "acceleration", vertical: "Media and Entertainment", invitedAt: expect.any(Date) as Date },
    ]);
    const startups = async () =>
      (await run(MEERA, `SELECT 1 FROM startups WHERE id = $1 UNION ALL SELECT 1 FROM startup_members WHERE startup_id = $1`, [DECCAN])).rowCount;
    const figures = async () => (await run(MEERA, `SELECT 1 FROM startup_finances WHERE startup_id = $1`, [DECCAN])).rowCount;
    expect(await startups()).toBe(0);
    expect(await figures()).toBe(0);
    expect(await withUserDb(SUNITA, listInvitations)).toEqual([]);
    await answer(MEERA, "active");
    expect(await startups()).toBeGreaterThan(0);
    expect(await figures()).toBe(0);
  });

  it("closes an old invitation the moment someone else is proposed", async () => {
    await invite(MEERA);
    await propose(SUNITA);
    expect(await withUserDb(MEERA, listInvitations)).toEqual([]);
    await expect(answer(MEERA, "active")).rejects.toThrow(/invitation_closed/);
  });

  it("lets nobody skip a step", async () => {
    await expect(run(PM2, `UPDATE specialist_requests SET status = 'approved' WHERE id = $1`, [id])).rejects.toThrow(/cannot approve/);
    await expect(run(AARTI, `UPDATE specialist_requests SET proposed_mentor_id = $2 WHERE id = $1`, [id, MEERA])).rejects.toThrow(/only withdraw/);
    expect((await run(PM1, `UPDATE specialist_requests SET status = 'withdrawn' WHERE id = $1`, [id])).rowCount).toBe(0);
    await expect(
      run(PM2, `INSERT INTO mentor_assignments (startup_id, mentor_id, kind, starts_on, ends_on, status) VALUES ($1, $2, 'specialist', CURRENT_DATE, CURRENT_DATE, 'active')`, [DECCAN, MEERA])
    ).rejects.toThrow(/row-level security/);
  });
});

describe("choosing a mentor", () => {
  it("leaves out mentors who already work with the startup, were asked, or said no", async () => {
    const candidates = async () =>
      withUserDb(PM2, async (client) => {
        const request = await getRequest(client, id);
        return request ? (await listCandidates(client, request)).map((mentor) => mentor.id) : [];
      });
    expect(await candidates()).toEqual(expect.arrayContaining([MEERA, SUNITA]));
    expect(await candidates()).not.toContain(VIKRAM);
    await invite(MEERA);
    await answer(MEERA, "declined by mentor");
    expect(await candidates()).not.toContain(MEERA);
  });

  it("counts a mentor's whole workload for staff, and tells nobody else", async () => {
    const load = (who: string) => run(who, `SELECT startups_now FROM mentor_workload() WHERE mentor_id = $1`, [SUNITA]);
    // Priya manages none of Sunita's startups and still learns there are two.
    expect((await load(PM2)).rows).toEqual([{ startups_now: 2 }]);
    for (const who of [SUNITA, AARTI]) expect((await load(who)).rowCount).toBe(0);
    await expect(run(PM2, `SELECT * FROM request_recipients($1)`, [id])).rejects.toThrow(/permission denied/);
    const heard = await withAuthDb((client) => client.query(`SELECT role FROM request_recipients($1) ORDER BY role`, [id]));
    expect(heard.rows).toEqual([{ role: "founder" }, { role: "portfolio_manager" }]);
  });
});
