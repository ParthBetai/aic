import { z } from "zod";

export const userRoleSchema = z.enum(["admin", "portfolio_manager", "mentor", "founder"]);

export const otpRequestSchema = z.object({
  email: z.email({ error: "badEmail" }).max(254),
});

export const otpVerifySchema = z.object({
  email: z.email({ error: "badEmail" }).max(254),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, { error: "badCode" }),
});

export const mfaVerifySchema = z.object({
  code: z
    .string()
    .trim()
    .min(6)
    .max(20),
});

export const inviteCreateSchema = z
  .object({
    email: z.email({ error: "badEmail" }).max(254),
    role: userRoleSchema,
    startupId: z.uuid().optional(),
  })
  // A founder with no startup would join and find nothing there.
  .refine((v) => v.role !== "founder" || v.startupId, { error: "founderNeedsStartup", path: ["role"] });

export const inviteAcceptSchema = z.object({
  token: z.string().trim().min(20).max(200),
  fullName: z
    .string()
    .trim()
    .min(1, { error: "required" })
    .max(120, { error: "tooLong" }),
  language: z.enum(["en", "hi"]).default("en"),
  adultConfirmed: z.boolean().refine((val) => val === true),
  consentPhoneReminders: z.boolean().default(false),
  consentSpeechToText: z.boolean().default(false),
  noticeVersion: z.string().max(40).optional(),
  phone: z
    .string()
    .trim()
    .max(24)
    .optional()
    .refine(
      (val) => !val || /^[+\d\s\-()]{7,24}$/.test(val),
      { error: "badPhone" }
    ),
});

export const revokeSessionSchema = z.object({
  sessionId: z.uuid(),
});

export const mfaResetSchema = z.object({
  personId: z.uuid(),
});
