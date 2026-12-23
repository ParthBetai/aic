import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { assertSafeSeedTarget } from "./seed-guard";

function getAdminUrl(): string {
  const url = process.env.DATABASE_ADMIN_URL;
  if (!url) {
    throw new Error("DATABASE_ADMIN_URL is required to seed the database.");
  }
  return url;
}

async function main(): Promise<void> {
  const url = getAdminUrl();
  assertSafeSeedTarget(url, process.env.NODE_ENV);

  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const sql = fs.readFileSync(path.join(process.cwd(), "db", "seed.sql"), "utf8");
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("COMMIT");
      console.log("Seed data loaded.");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
