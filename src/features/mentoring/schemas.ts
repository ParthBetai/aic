import { z } from "zod";
import { VERTICALS } from "@/features/startups/schemas";
import { clockTime, isoDate, optionalText } from "@/lib/validation";

/** Left out by mentors, who write for themselves. Row level security refuses anyone but an admin who sends another id. */
const mentorId = z.uuid().optional();

export const mentorProfileSchema = z.object({
  headline: optionalText(160),
  expertise: optionalText(500).transform((v) => [...new Set(v.split(",").map((e) => e.trim()).filter(Boolean))]),
  verticals: z.array(z.enum(VERTICALS)).default([]),
  mentorId,
});

export const availabilitySchema = z
  .object({
    kind: z.enum(["recurring", "available_override", "unavailable_override"], { error: "required" }),
    date: isoDate,
    from: clockTime,
    to: clockTime,
    mentorId,
  })
  .refine((v) => v.to > v.from, { error: "endBeforeStart", path: ["to"] });

// In the order of the form, because the first thing missing is the one a person is sent to.
export const assignmentSchema = z.object({
  mentorId: z.uuid({ error: "required" }),
  startupId: z.uuid({ error: "required" }),
  startsOn: isoDate,
  months: z.coerce.number({ error: "checkField" }).int({ error: "checkField" }).min(1, { error: "checkField" }).max(36, { error: "checkField" }),
  overrideReason: optionalText(500),
});

export const assignmentDatesSchema = z
  .object({ startsOn: isoDate, endsOn: isoDate, overrideReason: optionalText(500).default(""), confirmed: z.boolean().default(false) })
  .refine((v) => v.endsOn >= v.startsOn, { error: "endBeforeStart", path: ["endsOn"] });

export const endAssignmentSchema = z.object({ confirmed: z.boolean().default(false) });
