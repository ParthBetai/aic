import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().min(1, { error: "DATABASE_URL is required" }),
  DATABASE_AUTH_URL: z.string().min(1, { error: "DATABASE_AUTH_URL is required" }),
  AUTH_SECRET: z.string().min(16, { error: "AUTH_SECRET must be at least 16 characters" }),
  MFA_ENCRYPTION_KEY: z.string().min(16, { error: "MFA_ENCRYPTION_KEY must be at least 16 characters" }),
  APP_ORIGIN: z.url({ error: "APP_ORIGIN must be a valid URL" }).default("http://127.0.0.1:3000"),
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
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = serverEnvSchema.safeParse(process.env);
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
