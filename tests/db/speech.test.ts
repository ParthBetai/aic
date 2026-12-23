import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { hasConsent } from "@/features/speech/repo";
import { closeDbPools, withUserDb } from "@/lib/db";

const SUNITA = "10000000-0000-4000-8000-000000000011";
const VIKRAM = "10000000-0000-4000-8000-000000000012";
const owner = new Client({ connectionString: process.env.DATABASE_ADMIN_URL });

beforeAll(() => owner.connect().then(() => undefined));
afterAll(async () => {
  await owner.end();
  await closeDbPools();
});

describe("optional uses and repeated attempts", () => {
  it("the newest answer decides, for one purpose and one person", async () => {
    const consent = (who: string) => withUserDb(who, (client) => hasConsent(client, who, "speech_to_text"));
    expect(await consent(SUNITA)).toBe(true);
    expect(await consent(VIKRAM)).toBe(false);
    await withUserDb(SUNITA, (client) =>
      client.query(`INSERT INTO consents (person_id, purpose, notice_version, choice) VALUES ($1, 'speech_to_text', '1.0-draft', 'withdrawn')`, [SUNITA])
    );
    expect(await consent(SUNITA)).toBe(false);
    expect(await withUserDb(SUNITA, (client) => hasConsent(client, SUNITA, "phone_reminders"))).toBe(true);
  });

  it("nobody can answer for someone else", async () => {
    await expect(
      withUserDb(SUNITA, (client) =>
        client.query(`INSERT INTO consents (person_id, purpose, notice_version, choice) VALUES ($1, 'speech_to_text', '1.0-draft', 'granted')`, [VIKRAM])
      )
    ).rejects.toThrow(/row-level security/);
  });

  it("counts attempts for each person, and starts again when the time has passed", async () => {
    const attempt = (who: string) =>
      withUserDb(who, async (client) =>
        (await client.query<{ ok: boolean }>(`SELECT take_attempt('test', 2, INTERVAL '1 hour') AS ok`)).rows[0]?.ok
      );
    expect([await attempt(SUNITA), await attempt(SUNITA), await attempt(SUNITA)]).toEqual([true, true, false]);
    expect(await attempt(VIKRAM)).toBe(true);
    await owner.query(`UPDATE auth_rate_limits SET window_started_at = now() - INTERVAL '61 minutes' WHERE bucket_key = $1`, [`test:${SUNITA}`]);
    expect(await attempt(SUNITA)).toBe(true);
  });
});
