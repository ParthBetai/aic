import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { getServerEnv } from "@/lib/env";

export type ServiceJobName =
  | "auth_otp_request"
  | "auth_otp_verify"
  | "auth_mfa"
  | "auth_session_create"
  | "auth_session_lookup"
  | "auth_session_revoke"
  | "invite_lookup"
  | "invite_accept"
  | "admin_invite_create"
  | "admin_people_list"
  | "admin_profile_update"
  | "audit_write"
  | "retention_job";

declare global {
  var __aicAppPool: Pool | undefined;
  var __aicAdminPool: Pool | undefined;
}

export function getAppPool(): Pool {
  if (!globalThis.__aicAppPool) {
    const env = getServerEnv();
    globalThis.__aicAppPool = new Pool({
      connectionString: env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30_000,
    });
  }
  return globalThis.__aicAppPool;
}

function getAdminPool(): Pool {
  if (!globalThis.__aicAdminPool) {
    const env = getServerEnv();
    if (!env.DATABASE_ADMIN_URL) {
      throw new Error("DATABASE_ADMIN_URL is required for named server jobs.");
    }
    globalThis.__aicAdminPool = new Pool({
      connectionString: env.DATABASE_ADMIN_URL,
      max: 5,
      idleTimeoutMillis: 30_000,
    });
  }
  return globalThis.__aicAdminPool;
}

/**
 * Runs database work strictly as the unprivileged aic_app role inside a transaction
 * with app.user_id set locally. Row Level Security enforces all access rules.
 */
export async function withUserDb<T>(
  userId: string | null,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getAppPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId ?? ""]);
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Runs a named privileged server job (auth bootstrap, invite acceptance, retention).
 * Never pass user-supplied identifiers to bypass authorization checks.
 */
export async function withServiceJob<T>(
  _jobName: ServiceJobName,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getAdminPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function queryOne<T extends QueryResultRow>(
  client: PoolClient,
  text: string,
  values: ReadonlyArray<unknown>
): Promise<T | null> {
  const result = await client.query<T>(text, [...values]);
  return result.rows[0] ?? null;
}

export async function closeDbPools(): Promise<void> {
  if (globalThis.__aicAppPool) {
    await globalThis.__aicAppPool.end();
    globalThis.__aicAppPool = undefined;
  }
  if (globalThis.__aicAdminPool) {
    await globalThis.__aicAdminPool.end();
    globalThis.__aicAdminPool = undefined;
  }
}
