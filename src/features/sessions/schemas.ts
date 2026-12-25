import { z } from "zod";
import { clockTime, isoDate, istMoment, optionalText, requiredText } from "@/lib/validation";

const when = { date: isoDate, time: clockTime };
const confirmed = z.boolean().default(false);
const details = {
  title: requiredText(120),
  durationMinutes: z.coerce.number({ error: "checkField" }).int({ error: "checkField" }).min(15, { error: "checkField" }).max(480, { error: "checkField" }),
  mode: z.enum(["online", "in person"], { error: "required" }),
  place: requiredText(500),
  plan: optionalText(5000),
};

export const sessionCreateSchema = z
  .object({ assignmentId: z.uuid({ error: "required" }), ...when, ...details, confirmed })
  .transform((v) => ({ ...v, startsAt: istMoment(v.date, v.time) }));

export const sessionDetailsSchema = z.object({ ...details, confirmed });

export const sessionMoveSchema = z
  .object({ ...when, reason: requiredText(500), confirmed })
  .transform((v) => ({ ...v, startsAt: istMoment(v.date, v.time) }));

export const sessionCancelSchema = z.object({ reason: requiredText(500) });
const outcome = z.enum(["held", "missed", "planned"], { error: "required" });
/** from: what the page showed. The answer counts only while that is still so. */
export const sessionOutcomeSchema = z.object({ status: outcome, from: outcome.optional() });
export const actionDoneSchema = z.object({ done: z.boolean() });

const actionLineSchema = z.object({
  id: z.uuid(),
  action: requiredText(500),
  ownerId: z.uuid({ error: "required" }),
  dueOn: isoDate,
});
export type ActionLine = z.infer<typeof actionLineSchema>;
/** A line nobody wrote in counts as no line. */
export const isBlank = (line: ActionLine): boolean => !line.action.trim() && !line.dueOn && !line.ownerId;
/** The first part that still has to be filled in. */
export const missingIn = (line: ActionLine): "action" | "ownerId" | "dueOn" | null =>
  !line.action.trim() ? "action" : !line.ownerId ? "ownerId" : !line.dueOn ? "dueOn" : null;
export const actionDetailsSchema = actionLineSchema.omit({ id: true });

export const notePayloadSchema = z.object({
  body: z.string().max(20_000, { error: "tooLong" }),
  baseVersion: z.number().int().min(0),
  finish: z.enum(["held", "missed", "moved"]).nullable(),
  lines: z.array(actionLineSchema).max(20),
  nothing: z.boolean(),
  suggested: z.object(when).nullable(),
});
export type NotePayload = z.infer<typeof notePayloadSchema>;

export type NoteAnswer =
  | { conflict: { body: string; version: number } }
  | { version: number; notice?: string };
