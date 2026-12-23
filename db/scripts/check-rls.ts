import { Client } from "pg";

const REQUIRED_ACTIONS = ["SELECT", "INSERT", "UPDATE", "DELETE"] as const;

function getAdminUrl(): string {
  const url = process.env.DATABASE_ADMIN_URL;
  if (!url) {
    throw new Error("DATABASE_ADMIN_URL is required to run RLS policy guard.");
  }
  return url;
}

async function main(): Promise<void> {
  const client = new Client({ connectionString: getAdminUrl() });
  await client.connect();

  try {
    const tablesRes = await client.query<{
      tablename: string;
      rowsecurity: boolean;
      forcerowsecurity: boolean;
    }>(`
      SELECT
        c.relname AS tablename,
        c.relrowsecurity AS rowsecurity,
        c.relforcerowsecurity AS forcerowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relkind = 'r'
      ORDER BY c.relname;
    `);

    if (tablesRes.rows.length === 0) {
      throw new Error("No tables found in public schema.");
    }

    const policiesRes = await client.query<{
      tablename: string;
      cmd: string;
      policyname: string;
    }>(`
      SELECT tablename, cmd, policyname
      FROM pg_policies
      WHERE schemaname = 'public';
    `);

    const policyMap = new Map<string, Set<string>>();
    for (const row of policiesRes.rows) {
      const set = policyMap.get(row.tablename) ?? new Set<string>();
      set.add(row.cmd);
      policyMap.set(row.tablename, set);
    }

    const errors: string[] = [];

    for (const table of tablesRes.rows) {
      if (!table.rowsecurity) {
        errors.push(`Table "${table.tablename}" does NOT have ROW LEVEL SECURITY enabled.`);
      }
      if (!table.forcerowsecurity) {
        errors.push(`Table "${table.tablename}" does NOT have FORCE ROW LEVEL SECURITY enabled.`);
      }
      const cmds = policyMap.get(table.tablename) ?? new Set<string>();
      for (const action of REQUIRED_ACTIONS) {
        if (!cmds.has(action) && !cmds.has("ALL")) {
          errors.push(`Table "${table.tablename}" is missing an explicit RLS policy for ${action}.`);
        }
      }
    }

    const appRoleRes = await client.query<{
      rolsuper: boolean;
      rolbypassrls: boolean;
      rolcreaterole: boolean;
      rolcreatedb: boolean;
    }>(`SELECT rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname = 'aic_app'`);

    const appRole = appRoleRes.rows[0];
    if (!appRole) {
      errors.push(`Restricted role "aic_app" does not exist.`);
    } else if (appRole.rolsuper || appRole.rolbypassrls || appRole.rolcreaterole || appRole.rolcreatedb) {
      errors.push(`Role "aic_app" has elevated privileges (must be NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB).`);
    }

    if (errors.length > 0) {
      console.error("RLS guard failed:");
      for (const error of errors) {
        console.error(`  - ${error}`);
      }
      process.exit(1);
    }

    console.log(
      `RLS guard passed: ${tablesRes.rows.length} tables verified with ENABLE + FORCE RLS and explicit SELECT/INSERT/UPDATE/DELETE policies; aic_app is unprivileged.`
    );
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("RLS guard failed:", err);
  process.exit(1);
});
