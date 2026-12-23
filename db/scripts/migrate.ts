import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";

function getAdminUrl(): string {
  const url = process.env.DATABASE_ADMIN_URL;
  if (!url) {
    throw new Error("DATABASE_ADMIN_URL is required to run migrations.");
  }
  return url;
}

async function main(): Promise<void> {
  const client = new Client({ connectionString: getAdminUrl() });
  await client.connect();

  try {
    const migrationsDir = path.join(process.cwd(), "db", "migrations");
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".up.sql"))
      .sort();

    for (const file of files) {
      const version = file.replace(/\.up\.sql$/, "");
      const hasMigrationsTable = await client.query<{ exists: boolean }>(
        `SELECT to_regclass('public.schema_migrations') IS NOT NULL AS exists`
      );

      if (hasMigrationsTable.rows[0]?.exists) {
        const applied = await client.query<{ version: string }>(
          `SELECT version FROM schema_migrations WHERE version = $1`,
          [version]
        );
        if (applied.rowCount && applied.rowCount > 0) {
          console.log(`Skipping already applied migration ${version}`);
          continue;
        }
      }

      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      console.log(`Applying migration ${version}...`);
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(`INSERT INTO schema_migrations (version) VALUES ($1)`, [version]);
        await client.query("COMMIT");
        console.log(`Applied migration ${version}.`);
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
  console.error("Migration failed:", err);
  process.exit(1);
});
