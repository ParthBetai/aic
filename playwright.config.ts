import os from "node:os";
import path from "node:path";
import { defineConfig } from "@playwright/test";
import { testDbUrls } from "./tests/support/test-db";

const urls = testDbUrls("aic_test_e2e");
process.env.LOCAL_INBOX_DIR = path.join(os.tmpdir(), "aic_test_e2e_inbox");
/** Everything the app wrote while the tests ran. tests/e2e/after.spec.ts looks for personal data in it. */
export const SERVER_LOG = path.join(os.tmpdir(), "aic_test_e2e_server.log");

const env = {
  DATABASE_URL: urls.app,
  DATABASE_AUTH_URL: urls.auth,
  // Blank, not omitted: .env.local would otherwise supply the owner account to the running app.
  DATABASE_ADMIN_URL: "",
  LOCAL_INBOX_DIR: process.env.LOCAL_INBOX_DIR,
  AUTH_SECRET: "e2e-auth-secret-minimum-32-bytes-long-value",
  MFA_ENCRYPTION_KEY: "bG9jYWwtZGV2LW9ubHktbWZhLWtleS1jaGFuZ2UtMzJi",
  APP_ORIGIN: "http://127.0.0.1:3010",
  APP_NAME: "AIC Workspace",
  EMAIL_TRANSPORT: "file",
  EMAIL_FROM: "e2e@aic.test.invalid",
  SPEECH_SERVICE: "test",
  TRUST_PROXY: "false",
};

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 45_000,
  globalTimeout: 900_000,
  fullyParallel: true,
  // Six on an 8 GB computer ran it out of memory: each test took twice as long and the longest timed out.
  workers: 3,
  retries: 0,
  // On GitHub, each failure is also written on the run page, where it can be read without the log.
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: "http://127.0.0.1:3010",
    // Recording traces makes each test three times slower. To debug one, run it with --trace on.
    trace: "off",
    // A pretend microphone that beeps, and is always allowed.
    launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  },
  projects: [
    { name: "app", testIgnore: "after.spec.ts" },
    // Alone and last: speed cannot be measured beside other tests, and the logs are complete by then.
    { name: "after", testMatch: "after.spec.ts", dependencies: ["app"] },
  ],
  webServer: [
    {
      // The production build: the same code, headers and cookies that people will use.
      command:
        "npx tsx tests/support/build-e2e-db.ts && npm run build && npm run start -- -H 127.0.0.1 -p 3010 > \"" + SERVER_LOG + "\" 2>&1",
      url: "http://127.0.0.1:3010/api/health",
      reuseExistingServer: false,
      timeout: 180_000,
      env,
    },
    {
      // For /dev/ui, which production refuses to serve, and for the app with speech turned off.
      command: "npm run dev -- -H 127.0.0.1 -p 3011",
      url: "http://127.0.0.1:3011/api/health",
      reuseExistingServer: false,
      timeout: 90_000,
      env: { ...env, SPEECH_SERVICE: "off" },
    },
  ],
});
