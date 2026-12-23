import type { PoolClient } from "pg";
import { AppError } from "@/features/auth/guard";
import { writeAuditEvent } from "@/features/auth/repo";
import { collectPersonalData } from "@/features/privacy/repo";
import { queryOne } from "@/lib/db";

/** Limited and logged, whoever asks. */
export async function exportPerson(client: PoolClient, actorId: string, personId: string): Promise<{ file: string }> {
  const attempt = await queryOne<{ ok: boolean }>(client, `SELECT take_attempt('export', 20, INTERVAL '1 hour') AS ok`, []);
  if (!attempt?.ok) throw new AppError("tooManyAttempts", undefined, 429);
  await writeAuditEvent(client, { actorId, action: "data_exported", recordType: "profiles", recordId: personId });
  return { file: JSON.stringify(await collectPersonalData(client, personId), null, 2) };
}
