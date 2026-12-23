import { Client } from "pg";
import { generateOpaqueToken, normalizeEmail, sha256Hex } from "@/lib/crypto";

/** Every account starts with an invitation from an admin. This makes the one invitation that cannot. */
async function main(): Promise<void> {
  const email = normalizeEmail(process.argv[2] ?? "");
  const url = process.env.DATABASE_ADMIN_URL;
  if (!url) throw new Error("DATABASE_ADMIN_URL is required.");
  if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new Error("Give the admin's email address.");

  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const token = generateOpaqueToken(32);
    const { rowCount } = await client.query(
      `INSERT INTO invitations (email_normalized, token_hash, role, expires_at)
       SELECT $1, $2, 'admin', now() + INTERVAL '1 day'
       WHERE NOT EXISTS (SELECT 1 FROM profiles WHERE role = 'admin' AND status = 'active')`,
      [email, sha256Hex(token)]
    );
    if (!rowCount) throw new Error("There is already an active admin. Ask them for an invitation.");
    // The link goes to whoever runs this and nowhere else. It works once, for one day.
    process.stdout.write(`${process.env.APP_ORIGIN ?? "http://127.0.0.1:3000"}/join?token=${encodeURIComponent(token)}\n`);
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : "The invitation was not made.");
  process.exitCode = 1;
});
