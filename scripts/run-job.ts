import { Client } from "pg";
import { sendDueReminders } from "@/jobs/reminders";
import { applyRetention } from "@/jobs/retention";

// The named background jobs. Only these, and the database scripts, use the owner connection.
const JOBS: Record<string, (client: Client) => Promise<object>> = {
  reminders: (client) => sendDueReminders(client),
  // Only counts unless it is told to delete, so a mistyped command can never remove a record.
  retention: async (client) => {
    const remove = process.argv.includes("--delete");
    return { dryRun: !remove, ...(await applyRetention(client, { remove })) };
  },
};

async function main(): Promise<void> {
  const name = process.argv[2] ?? "";
  const job = JOBS[name];
  const url = process.env.DATABASE_ADMIN_URL;
  if (!job) throw new Error(`Unknown job. Use one of: ${Object.keys(JOBS).join(", ")}`);
  if (!url) throw new Error("DATABASE_ADMIN_URL is required to run a background job.");

  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    // Counts only: a log must never hold a name or an address.
    process.stdout.write(`${JSON.stringify({ job: name, ...(await job(client)) })}\n`);
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : "The job failed.");
  process.exitCode = 1;
});
