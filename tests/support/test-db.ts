import { execSync } from "node:child_process";
import { Client } from "pg";

const OWNER_URL =
  process.env.DATABASE_ADMIN_URL ||
  "postgres://aic_owner:local_dev_owner_change_me@127.0.0.1:5432/aic_workspace";
const APP_URL =
  process.env.DATABASE_URL || "postgres://aic_app:local_dev_app_change_me@127.0.0.1:5432/aic_workspace";
const AUTH_URL =
  process.env.DATABASE_AUTH_URL ||
  "postgres://aic_auth:local_dev_auth_change_me@127.0.0.1:5432/aic_workspace";

export const TEMPLATE_DB = "aic_test_template";

function withDatabase(url: string, name: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

export function testDbUrls(name: string) {
  return {
    owner: withDatabase(OWNER_URL, name),
    app: withDatabase(APP_URL, name),
    auth: withDatabase(AUTH_URL, name),
  };
}

export async function recreateDb(name: string, template?: string): Promise<void> {
  if (!/^aic_test_[a-z0-9_]+$/.test(name)) throw new Error(`Refusing to recreate database "${name}".`);
  const client = new Client({ connectionString: withDatabase(OWNER_URL, "postgres") });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await client.query(`CREATE DATABASE ${name}${template ? ` TEMPLATE ${template}` : ""}`);
  } finally {
    await client.end();
  }
}

export function runDbScript(script: "migrate" | "seed" | "rollback", name: string): void {
  execSync(`npx tsx db/scripts/${script}.ts`, {
    env: { ...process.env, DATABASE_ADMIN_URL: testDbUrls(name).owner },
    stdio: "pipe",
  });
}
