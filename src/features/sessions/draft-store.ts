import { readDevice, useDeviceKey, useDeviceValue, writeDevice } from "@/lib/device-store";
import type { ActionLine, NotePayload } from "@/features/sessions/schemas";

/** What one person has written in one session and the server has not yet confirmed. */
export interface NoteDraft {
  body: string;
  baseVersion: number;
  /** The shared words this person started from. While body is still the same, they have changed nothing. */
  baseBody?: string;
  lines: ActionLine[];
  nothing: boolean;
  suggested: NotePayload["suggested"];
  finish: NotePayload["finish"];
  from?: NotePayload["from"];
  /** Sent but not answered. It is sent again word for word, so the server can tell it is the same one. */
  inflight: NotePayload | null;
  conflict: { body: string; version: number } | null;
}

// Here and not beside the schemas: those bring the whole validation library, which the browser does not need.
/** A line nobody wrote in counts as no line. */
export const isBlank = (line: ActionLine): boolean => !line.action.trim() && !line.dueOn && !line.ownerId;
/** The first part that still has to be filled in. */
export const missingIn = (line: ActionLine): "action" | "ownerId" | "dueOn" | null =>
  !line.action.trim() ? "action" : !line.ownerId ? "ownerId" : !line.dueOn ? "dueOn" : null;

const prefix = (userId: string) => `aic-note:${userId}:`;
export const draftKey = (userId: string, sessionId: string) => prefix(userId) + sessionId;

function parse(raw: string | null): NoteDraft | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as NoteDraft;
  } catch {
    return null;
  }
}

export const readDraft = (key: string) => parse(readDevice(key));
export const writeDraft = (key: string, draft: NoteDraft | null) =>
  writeDevice(key, draft ? JSON.stringify(draft) : null);
export const useDraft = (key: string) => parse(useDeviceValue(key));

export const useUnsentSession = (userId: string) =>
  useDeviceKey(prefix(userId))?.slice(prefix(userId).length) ?? null;
