import { recreateDb, runDbScript, TEMPLATE_DB } from "./test-db";

/** Builds the template from nothing, and proves every run that rollback works on a database holding data. */
export default async function setup(): Promise<void> {
  await recreateDb(TEMPLATE_DB);
  for (const script of ["migrate", "seed", "rollback", "migrate", "seed"] as const) {
    runDbScript(script, TEMPLATE_DB);
  }
}
