import { getServerEnv } from "@/lib/env";

/** Next.js runs this once, before the first request. Missing or unsafe settings stop the server here, with the reason. */
export function register(): void {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try {
      getServerEnv();
    } catch (err) {
      console.error((err as Error).message);
      // Next.js would stay up and answer every request with an error, which looks like a running server to its host.
      process.exit(1);
    }
  }
}
