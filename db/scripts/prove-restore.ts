import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "pg";

/**
 * Takes a backup, restores it into a new database, compares the two, and removes the new one.
 * Needs pg_dump and pg_restore on the PATH. The backup file holds personal data, so it is deleted at the end.
 */
const RESTORED = "aic_restore_check";

async function describe(url: string): Promise<Record<string, string>> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    // A time zone set on one database is not in its backup, and the same moment would read differently in the copy.
    await client.query("SET timezone TO 'UTC'");
    const found: Record<string, string> = {};
    const { rows } = await client.query<{ name: string }>(
      "SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename"
    );
    for (const { name } of rows) {
      const table = client.escapeIdentifier(name);
      const content = await client.query<{ value: string }>(
        `SELECT count(*) || ' rows, ' || COALESCE(md5(string_agg(t::text, '|' ORDER BY t::text)), '-') AS value FROM ${table} t`
      );
      found[name] = content.rows[0]?.value ?? "";
    }
    const rules = await client.query<{ value: string }>(
      `SELECT concat_ws('; ',
         (SELECT count(*) || ' policies ' || md5(string_agg(concat_ws(' ', tablename, policyname, roles, cmd, qual, with_check), '|' ORDER BY tablename, policyname)) FROM pg_policies),
         (SELECT count(*) || ' protected tables' FROM pg_class WHERE relrowsecurity AND relforcerowsecurity),
         -- tgenabled: a trigger that is there but switched off protects nothing.
         (SELECT count(*) || ' triggers ' || md5(string_agg(pg_get_triggerdef(oid) || tgenabled::text, '|' ORDER BY tgrelid::regclass::text, tgname))
          FROM pg_trigger WHERE NOT tgisinternal),
         (SELECT count(*) || ' functions ' || md5(string_agg(pg_get_functiondef(p.oid), '|' ORDER BY p.oid::regprocedure::text))
          FROM pg_proc p WHERE pronamespace = 'public'::regnamespace AND prokind = 'f'),
         (SELECT count(*) || ' views ' || md5(string_agg(concat_ws(' ', relname, reloptions, pg_get_viewdef(oid)), '|' ORDER BY relname))
          FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'v'),
         (SELECT 'grants ' || md5(string_agg(g, '|' ORDER BY g)) FROM (
            SELECT concat_ws(' ', grantee, table_name, privilege_type) AS g FROM information_schema.role_table_grants WHERE table_schema = 'public'
            UNION ALL
            SELECT concat_ws(' ', grantee, routine_name, privilege_type) FROM information_schema.role_routine_grants WHERE routine_schema = 'public'
          ) every_grant)) AS value`
    );
    found["access rules"] = rules.rows[0]?.value ?? "";
    return found;
  } finally {
    await client.end();
  }
}

async function main(): Promise<void> {
  const source = process.env.DATABASE_ADMIN_URL;
  if (!source) throw new Error("DATABASE_ADMIN_URL is required.");
  const target = new URL(source);
  target.pathname = `/${RESTORED}`;
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "aic-backup-"));
  const file = path.join(folder, "aic.dump");
  const admin = new Client({ connectionString: source });
  await admin.connect();
  try {
    const started = Date.now();
    execFileSync("pg_dump", ["--format=custom", `--file=${file}`, source]);
    const saved = Date.now();
    // Fails if the database exists, so nothing of anyone else's is ever replaced.
    await admin.query(`CREATE DATABASE ${RESTORED}`);
    try {
      execFileSync("pg_restore", ["--exit-on-error", `--dbname=${target}`, file]);
      const restored = Date.now();
      const [before, after] = [await describe(source), await describe(target.toString())];
      const different = Object.keys({ ...before, ...after }).filter((name) => before[name] !== after[name]);
      for (const [name, value] of Object.entries(after)) process.stdout.write(`${name}: ${value}\n`);
      if (different.length > 0) throw new Error(`Not the same after the restore: ${different.join(", ")}`);
      process.stdout.write(
        `Restored copy is identical. Backup ${saved - started} ms, ${fs.statSync(file).size} bytes. Restore ${restored - saved} ms.\n`
      );
    } finally {
      await admin.query(`DROP DATABASE ${RESTORED} WITH (FORCE)`);
    }
  } finally {
    await admin.end();
    fs.rmSync(folder, { recursive: true });
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : "The restore was not proven.");
  process.exitCode = 1;
});
