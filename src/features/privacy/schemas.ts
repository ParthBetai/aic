import { z } from "zod";
import { REQUEST_TYPES } from "@/features/privacy/repo";

const required = z.string({ error: "required" }).trim().min(1, { error: "required" });
const phone = z
  .string()
  .trim()
  .refine((value) => value === "" || /^[+\d\s\-()]{7,24}$/.test(value), { error: "badPhone" });
const fullName = required.max(120, { error: "tooLong" });

export const ownDetailsSchema = z.object({ fullName, phone });
export const personDetailsSchema = z.object({
  fullName,
  phone,
  email: z.preprocess((value) => (typeof value === "string" ? value.trim().toLowerCase() : value), z.email({ error: "badEmail" }).max(254)),
});
export const dataRequestSchema = z.object({
  type: z.enum(REQUEST_TYPES, { error: "required" }),
  detail: required.max(2000, { error: "tooLong" }),
});
export const dataAnswerSchema = z.object({
  status: z.enum(["completed", "rejected"]),
  answer: required.max(2000, { error: "tooLong" }),
});
/** A month at the least, so a slip of the hand cannot empty the records overnight. */
export const retentionSchema = z.object({
  days: z.coerce.number({ error: "badDays" }).int({ error: "badDays" }).min(30, { error: "badDays" }).max(3650, { error: "badDays" }),
});
export const noticeSchema = z.object({
  version: required.max(40, { error: "tooLong" }),
  en: required.max(20_000, { error: "tooLong" }),
  hi: required.max(20_000, { error: "tooLong" }),
});
