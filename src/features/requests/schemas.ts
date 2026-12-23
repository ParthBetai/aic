import { z } from "zod";
import { optionalText, requiredText } from "@/lib/validation";

export const requestCreateSchema = z.object({ startupId: z.uuid({ error: "required" }), need: requiredText(1000) });
export const requestMentorSchema = z.object({ mentorId: z.uuid({ error: "required" }) });
export const requestCloseSchema = z.object({ reason: optionalText(500) });
export const invitationAnswerSchema = z.object({ accept: z.boolean() });
