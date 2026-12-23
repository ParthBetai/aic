export function assertSafeSeedTarget(
  connectionString: string,
  nodeEnv: string | undefined
): void {
  if (nodeEnv === "production") {
    throw new Error("Refusing to load invented test seed data when NODE_ENV=production.");
  }
  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    throw new Error("Refusing to seed: DATABASE_ADMIN_URL is not a valid URL.");
  }

  const host = parsed.hostname.toLowerCase();
  const dbName = parsed.pathname.replace(/^\/+/, "").toLowerCase();
  const localHosts = new Set(["127.0.0.1", "localhost", "::1", "[::1]", "postgres"]);

  if (!localHosts.has(host)) {
    throw new Error(
      `Refusing to load invented test seed data into non-local database host "${host}".`
    );
  }

  const looksLocalOrTestDb =
    dbName.endsWith("_test") ||
    dbName.includes("test") ||
    dbName.includes("local") ||
    dbName.includes("dev") ||
    dbName === "aic_workspace";

  if (!looksLocalOrTestDb) {
    throw new Error(
      `Refusing to load invented test seed data into unrecognized database "${dbName}".`
    );
  }
}
