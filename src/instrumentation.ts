/** Next.js runs this once, before the first request. Missing or unsafe settings stop the server here, with the reason. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Loaded here: this file is also built for the Edge runtime, which has no Node.js modules.
    const { getServerEnv } = await import("@/lib/env");
    try {
      getServerEnv();
    } catch (err) {
      console.error((err as Error).message);
      // Next.js would stay up and answer every request with an error, which looks like a running server to its host.
      process.exit(1);
    }
  }
}
