import type { PoolClient } from "pg";
import { getSpeechService } from "@/features/speech/service";
import { queryOne } from "@/lib/db";

export type Purpose = "phone_reminders" | "speech_to_text";

/** The newest answer counts, so saying no takes effect at once. */
export async function hasConsent(client: PoolClient, personId: string, purpose: Purpose): Promise<boolean> {
  const latest = await queryOne<{ choice: string }>(
    client,
    `SELECT choice FROM consents WHERE person_id = $1 AND purpose = $2 ORDER BY recorded_at DESC, created_at DESC LIMIT 1`,
    [personId, purpose]
  );
  return latest?.choice === "granted";
}

/** Null when no speech service is set up, so the page offers typing alone. */
export async function speechFor(client: PoolClient, personId: string): Promise<{ allowed: boolean } | null> {
  return getSpeechService() ? { allowed: await hasConsent(client, personId, "speech_to_text") } : null;
}
