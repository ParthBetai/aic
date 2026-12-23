import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";

function getAdminUrl(): string {
  const url = process.env.DATABASE_ADMIN_URL;
  if (!url) {
    throw new Error("DATABASE_ADMIN_URL is required to roll back migrations.");
  }
  return url;
}

async function main(): Promise<void> {
  const client = new Client({ connectionString: getAdminUrl() });
  await client.connect();

  try {
    const hasTable = await client.query<{ exists: boolean }>(
      `SELECT to_regclass('public.schema_migrations') IS NOT NULL AS exists`
    );
    if (!hasTable.rows[0]?.exists) {
      console.log("No schema_migrations table present; nothing to roll back.");
      return;
    }

    const applied = await client.query<{ version: string }>(
      `SELECT version FROM schema_migrations ORDER BY applied_at DESC, version DESC`
    );

    const migrationsDir = path.join(process.cwd(), "db", "migrations");
    for (const row of applied.rows) {
      const downFile = path.join(migrationsDir, `${row.version}.down.sql`);
      if (!fs.existsSync(downFile)) {
        throw new Error(`Missing down migration file: ${downFile}`);
      }
      const sql = fs.readFileSync(downFile, "utf8");
      console.log(`Rolling back ${row.version}...`);
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("COMMIT");
        console.log(`Rolled back ${row.version}.`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("Rollback failed:", err);
  process.exit(1);
});
