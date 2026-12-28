import { execSync } from "node:child_process";
import fs from "node:fs";
import { Client } from "pg";
import { demoOwnerUrl, demoSettings, isDemo } from "@/lib/demo";

const FIRST_INVENTED_PERSON = "10000000-0000-4000-8000-000000000001";

/** Before a demo is built: the rules, the two limited accounts with their own passwords, and the invented people once. */
async function main(): Promise<void> {
  if (!isDemo) throw new Error("This prepares a demo only. See vercel.json.");
  const owner = demoOwnerUrl();
  const settings = demoSettings();
  const run = (script: string) =>
    execSync(`npx tsx db/scripts/${script}.ts`, { env: { ...process.env, DATABASE_ADMIN_URL: owner }, stdio: "inherit" });

  const client = new Client({ connectionString: owner });
  await client.connect();
  try {
    const has = async (sql: string) => Boolean((await client.query(sql)).rowCount);
    if (
      (await has("SELECT 1 WHERE to_regclass('public.profiles') IS NOT NULL")) &&
      (await has("SELECT 1 FROM profiles LIMIT 1")) &&
      !(await has(`SELECT 1 FROM profiles WHERE id = '${FIRST_INVENTED_PERSON}'`))
    ) {
      throw new Error("This database already holds other people. A demo needs an empty database of its own.");
    }
    run("migrate");
    for (const address of [settings.DATABASE_URL, settings.DATABASE_AUTH_URL]) {
      const { username, password } = new URL(address ?? "");
      await client.query(`ALTER ROLE ${client.escapeIdentifier(username)} PASSWORD ${client.escapeLiteral(password)}`);
    }
    if (!(await has("SELECT 1 FROM profiles LIMIT 1"))) {
      await client.query(`BEGIN; ${fs.readFileSync("db/seed.sql", "utf8")}; COMMIT;`);
      console.log("Invented people added.");
    }
    run("check-rls");
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : "The demo could not be prepared.");
  process.exit(1);
});
