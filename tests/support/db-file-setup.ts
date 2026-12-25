import os from "node:os";
import path from "node:path";
import { recreateDb, TEMPLATE_DB, testDbUrls } from "./test-db";

// Each test file gets its own copy, so files run side by side without touching each other or the dev database.
const name = `aic_test_w${process.env.VITEST_POOL_ID ?? "1"}`;
const urls = testDbUrls(name);
await recreateDb(name, TEMPLATE_DB);
process.env.DATABASE_ADMIN_URL = urls.owner;
process.env.DATABASE_URL = urls.app;
process.env.DATABASE_AUTH_URL = urls.auth;
process.env.LOCAL_INBOX_DIR = path.join(os.tmpdir(), `${name}_inbox`);
process.env.APP_ORIGIN ??= "http://127.0.0.1:3000";
process.env.AUTH_SECRET ??= "db-test-auth-secret-minimum-32-bytes";
process.env.MFA_ENCRYPTION_KEY ??= "bG9jYWwtZGV2LW9ubHktbWZhLWtleS1jaGFuZ2UtMzJi";
