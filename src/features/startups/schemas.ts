import { z } from "zod";
import { isoDate, optionalText, requiredText } from "@/lib/validation";

export const STAGES = ["pre-incubation", "incubation", "acceleration"] as const;
export const VERTICALS = ["Emerging Tech", "Social Business", "Media and Entertainment"] as const;
export const PRODUCT_STATUSES = ["prototype", "market ready"] as const;
export const STARTUP_STATUSES = ["active", "graduated", "paused", "closed"] as const;

const startupFields = z.object({
  name: requiredText(120),
  synopsis: optionalText(280),
  productStatus: z.enum(PRODUCT_STATUSES, { error: "required" }),
  cohortId: z.uuid({ error: "required" }),
  stage: z.enum(STAGES, { error: "required" }),
  vertical: z.enum(VERTICALS, { error: "required" }),
  status: z.enum(STARTUP_STATUSES, { error: "required" }),
  managerId: z.uuid().or(z.literal("").transform(() => null)),
});

export const startupCreateSchema = startupFields.omit({ status: true });

/** Each role's form sends only its own fields. The database refuses any field that role may not change. */
export const startupUpdateSchema = startupFields.partial();

const rupees = z
  .string({ error: "badMoney" })
  .transform((v) => v.replace(/[,\s₹]/g, ""))
  .pipe(z.string().regex(/^\d{1,15}$/, { error: "badMoney" }));

export const figuresSchema = z.object({
  year: z
    .string()
    .trim()
    .regex(/^20\d{2}-\d{2}$/, { error: "badYear" })
    .refine((v) => (Number(v.slice(2, 4)) + 1) % 100 === Number(v.slice(5)), { error: "badYear" }),
  revenue: rupees,
  funding: rupees,
});

export const cohortSchema = z
  .object({ id: z.uuid().optional(), name: requiredText(80), startsOn: isoDate, endsOn: isoDate })
  .refine((v) => v.endsOn >= v.startsOn, { error: "endBeforeStart", path: ["endsOn"] });
