import type { UserRole } from "@/features/auth/types";
import { hmacSha256Hex } from "@/lib/crypto";

/** Fixed when the app is built, and switched on in vercel.json only. Everyone in a demo is invented, and it sends no emails. */
export const isDemo = process.env.DEMO === "true";

/** One of each role from db/seed.sql. */
export const DEMO_PEOPLE: ReadonlyArray<{ role: UserRole; email: string }> = [
  { role: "admin", email: "admin@aic.test.invalid" },
  { role: "portfolio_manager", email: "pm1@aic.test.invalid" },
  { role: "mentor", email: "sunita@aic.test.invalid" },
  { role: "founder", email: "farhan@aic.test.invalid" },
];

/** An address under .invalid can belong to nobody, so showing its code never lets anyone into a real person's account. */
export const isInvented = (email: string): boolean => email.trim().toLowerCase().endsWith(".invalid");

type Env = Record<string, string | undefined>;

/** Only the setup before a build connects with this. */
export function demoOwnerUrl(env: Env = process.env): string {
  if (!env.DATABASE_URL_UNPOOLED) {
    throw new Error("The demo needs a database. In Vercel open Storage, add Neon, connect it to this project, then deploy again.");
  }
  return env.DATABASE_URL_UNPOOLED;
}

/** The host gives one database address. Everything else is worked out from its password, which only the server knows. */
export function demoSettings(env: Env = process.env): Env {
  const owner = new URL(demoOwnerUrl(env));
  const secret = (name: string) => hmacSha256Hex(`aic-demo:${name}`, owner.password);
  const as = (role: string) => {
    const url = new URL(env.DATABASE_URL ?? owner);
    url.username = role;
    url.password = secret(role);
    return url.toString();
  };
  const host = env.VERCEL_ENV === "production" ? env.VERCEL_PROJECT_PRODUCTION_URL : env.VERCEL_BRANCH_URL;
  return {
    ...env,
    DATABASE_URL: as("aic_app"),
    DATABASE_AUTH_URL: as("aic_auth"),
    AUTH_SECRET: secret("auth"),
    MFA_ENCRYPTION_KEY: secret("mfa"),
    APP_ORIGIN: env.APP_ORIGIN ?? `https://${host}`,
    SPEECH_SERVICE: "test",
  };
}
