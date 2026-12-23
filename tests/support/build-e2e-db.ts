import { recreateDb, runDbScript } from "./test-db";

recreateDb("aic_test_e2e")
  .then(() => {
    runDbScript("migrate", "aic_test_e2e");
    runDbScript("seed", "aic_test_e2e");
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
