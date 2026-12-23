import { z } from "zod";

export const userRoleSchema = z.enum(["admin", "portfolio_manager", "mentor", "founder"]);

export const otpRequestSchema = z.object({
  email: z.email({ error: "Enter a valid email address." }).max(254),
});

export const otpVerifySchema = z.object({
  email: z.email({ error: "Enter a valid email address." }).max(254),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, { error: "Enter the six-digit code from your email." }),
});

export const mfaVerifySchema = z.object({
  code: z
    .string()
    .trim()
    .min(6, { error: "Enter the six-digit authenticator code or a recovery code." })
    .max(20),
});

export const inviteCreateSchema = z.object({
  email: z.email({ error: "Enter a valid email address." }).max(254),
  role: userRoleSchema,
  startupId: z.uuid({ error: "Choose a valid startup." }).optional(),
});

export const inviteAcceptSchema = z.object({
  token: z.string().trim().min(20).max(200),
  fullName: z
    .string()
    .trim()
    .min(1, { error: "Enter your full name." })
    .max(120, { error: "Name must be 120 characters or fewer." }),
  language: z.enum(["en", "hi"]).default("en"),
  adultConfirmed: z.boolean().refine((val) => val === true, {
    error: "You must confirm you are 18 or older to create an account.",
  }),
  consentPhoneReminders: z.boolean().default(false),
  consentSpeechToText: z.boolean().default(false),
  phone: z
    .string()
    .trim()
    .max(24)
    .optional()
    .refine(
      (val) => !val || /^[+\d\s\-()]{7,24}$/.test(val),
      { error: "Enter a valid phone number or leave it blank." }
    ),
});

export const revokeSessionSchema = z.object({
  sessionId: z.uuid({ error: "Invalid session identifier." }),
});

export const mfaResetSchema = z.object({
  personId: z.uuid({ error: "Choose a valid person." }),
});
