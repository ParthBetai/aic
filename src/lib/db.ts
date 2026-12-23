import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { getServerEnv } from "@/lib/env";

declare global {
  var __aicAppPool: Pool | undefined;
  var __aicAuthPool: Pool | undefined;
}

/** A full pool gives an error page instead of a page that never answers. */
const WAIT_FOR_CONNECTION_MS = 10_000;

/**
 * Restricted domain application role (aic_app). Cannot bypass RLS and never owns tables.
 */
export function getAppPool(): Pool {
  if (!globalThis.__aicAppPool) {
    const env = getServerEnv();
    globalThis.__aicAppPool = new Pool({
      connectionString: env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: WAIT_FOR_CONNECTION_MS,
    });
  }
  return globalThis.__aicAppPool;
}

/**
 * Dedicated least-privilege auth role (aic_auth). Scoped ONLY to OTP, MFA, rate limits,
 * sessions, invitations, account creation on join, and audit inserts.
 * The running app never uses DATABASE_ADMIN_URL or the database owner account.
 */
function getAuthPool(): Pool {
  if (!globalThis.__aicAuthPool) {
    const env = getServerEnv();
    globalThis.__aicAuthPool = new Pool({
      connectionString: env.DATABASE_AUTH_URL,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: WAIT_FOR_CONNECTION_MS,
    });
  }
  return globalThis.__aicAuthPool;
}

/**
 * Runs database work strictly as the unprivileged aic_app role inside a transaction
 * with app.user_id set locally. Row Level Security enforces all access rules.
 * Never call it, or anything that calls it, inside fn: each call holds a connection, and enough of them at once stop the app.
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
 * Runs pre-auth or auth-management queries strictly as the restricted aic_auth role.
 */
export async function withAuthDb<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getAuthPool().connect();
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
  if (globalThis.__aicAuthPool) {
    await globalThis.__aicAuthPool.end();
    globalThis.__aicAuthPool = undefined;
  }
}
