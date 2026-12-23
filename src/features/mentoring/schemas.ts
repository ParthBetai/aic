import { z } from "zod";
import { VERTICALS } from "@/features/startups/schemas";
import { clockTime, isoDate, optionalText } from "@/lib/validation";

export const mentorProfileSchema = z.object({
  headline: optionalText(160),
  expertise: optionalText(500).transform((v) => [...new Set(v.split(",").map((e) => e.trim()).filter(Boolean))]),
  verticals: z.array(z.enum(VERTICALS)).default([]),
});

export const availabilitySchema = z
  .object({
    kind: z.enum(["recurring", "available_override", "unavailable_override"], { error: "required" }),
    date: isoDate,
    from: clockTime,
    to: clockTime,
  })
  .refine((v) => v.to > v.from, { error: "endBeforeStart", path: ["to"] });

export const assignmentSchema = z.object({
  startupId: z.uuid({ error: "required" }),
  mentorId: z.uuid({ error: "required" }),
  startsOn: isoDate,
  months: z.coerce.number({ error: "checkField" }).int({ error: "checkField" }).min(1, { error: "checkField" }).max(36, { error: "checkField" }),
  overrideReason: optionalText(500),
});

export const endAssignmentSchema = z.object({ confirmed: z.boolean().default(false) });
