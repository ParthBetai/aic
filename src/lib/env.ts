import { z } from "zod";
import { demoSettings, isDemo } from "@/lib/demo";

/** Every name for this computer. Anything else is reached over a network. */
export const LOCAL_HOSTS: ReadonlyArray<string> = ["127.0.0.1", "localhost", "::1", "[::1]"];

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().min(1, { error: "DATABASE_URL is required" }),
  DATABASE_AUTH_URL: z.string().min(1, { error: "DATABASE_AUTH_URL is required" }),
  AUTH_SECRET: z.string().min(16, { error: "AUTH_SECRET must be at least 16 characters" }),
  MFA_ENCRYPTION_KEY: z.string().min(16, { error: "MFA_ENCRYPTION_KEY must be at least 16 characters" }),
  // No default: a server that did not know its own address would pass for this computer and skip the checks below.
  APP_ORIGIN: z.url({ error: "APP_ORIGIN must be the address people open, like https://workspace.example.org" }),
  APP_NAME: z.string().min(1).default("AIC Workspace"),
  EMAIL_TRANSPORT: z.enum(["smtp", "file"]).default("file"),
  EMAIL_FROM: z.string().min(1).default("[AIC sender email]"),
  SMTP_HOST: z.string().default("127.0.0.1"),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SPEECH_SERVICE: z.enum(["off", "test"]).default("off"),
  TRUST_PROXY: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  TRUSTED_PROXY_IPS: z.string().default(""),
  TRUSTED_PROXY_SECRET: z.string().optional(),
  ENABLE_DEV_PAGES: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
}).refine((env) => !env.TRUST_PROXY || (env.TRUSTED_PROXY_SECRET ?? "").length >= 16, {
  path: ["TRUSTED_PROXY_SECRET"],
  error: "TRUSTED_PROXY_SECRET (16+ characters) is required when TRUST_PROXY is true",
}).superRefine((env, ctx) => {
  // What is fine on one computer and dangerous on the internet.
  const origin = URL.parse(env.APP_ORIGIN);
  if (!origin || LOCAL_HOSTS.includes(origin.hostname)) return;
  const refuse = (unsafe: boolean, name: keyof typeof env, message: string) => {
    if (unsafe) ctx.addIssue({ code: "custom", path: [name], message });
  };
  refuse(origin.protocol !== "https:", "APP_ORIGIN", "must start with https:// at a public address");
  for (const name of ["AUTH_SECRET", "MFA_ENCRYPTION_KEY"] as const) {
    refuse(env[name].length < 32 || env[name].startsWith("replace-with"), name, "needs its own random value of 32 characters or more");
  }
  for (const name of ["DATABASE_URL", "DATABASE_AUTH_URL"] as const) {
    refuse(env[name].includes("local_dev_"), name, "still has the password from the example settings");
  }
  // A demo sends no emails and holds nobody real.
  if (isDemo) return;
  refuse(env.EMAIL_TRANSPORT !== "smtp", "EMAIL_TRANSPORT", "must be smtp, or nobody receives a code to sign in");
  refuse(LOCAL_HOSTS.includes(env.SMTP_HOST) && env.SMTP_PORT === 1025, "SMTP_HOST", "still has the test mail server from the example settings");
  refuse(env.EMAIL_FROM.startsWith("["), "EMAIL_FROM", "still has the placeholder");
  refuse(!env.TRUST_PROXY, "TRUST_PROXY", "must be true, or everyone shares one limit on signing in");
  refuse(env.SPEECH_SERVICE === "test", "SPEECH_SERVICE", "must be off: test writes the same sample words for everyone");
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = serverEnvSchema.safeParse(isDemo ? demoSettings() : process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid server environment configuration: ${details}`);
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}

export function resetServerEnvCache(): void {
  cachedEnv = null;
}

export function isDevPagesEnabled(): boolean {
  if (process.env.NODE_ENV === "production") {
    return false;
  }
  return process.env.ENABLE_DEV_PAGES === "true" || process.env.NODE_ENV === "development";
}
