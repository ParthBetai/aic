import { z } from "zod";

// Messages are keys of the errors section in the language files.

export const requiredText = (max: number) =>
  z.string({ error: "required" }).trim().min(1, { error: "required" }).max(max, { error: "tooLong" });

export const optionalText = (max: number) =>
  z.string({ error: "checkField" }).trim().max(max, { error: "tooLong" });

export const isoDate = z.iso.date({ error: "badDate" });
export const clockTime = z.iso.time({ precision: -1, error: "badDate" });

/** People type India time whatever their device is set to. */
export const istMoment = (date: string, time: string): Date => new Date(`${date}T${time}:00+05:30`);
