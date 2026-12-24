import fs from "node:fs";
import { recreateDb, runDbScript } from "./test-db";

// Every email of this run is searched for personal data at the end, so none may be left from the last one.
if (process.env.LOCAL_INBOX_DIR) fs.rmSync(process.env.LOCAL_INBOX_DIR, { recursive: true, force: true });

recreateDb("aic_test_e2e")
  .then(() => {
    runDbScript("migrate", "aic_test_e2e");
    runDbScript("seed", "aic_test_e2e");
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
