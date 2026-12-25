"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { draftKey, readDraft, useDraft, writeDraft, type NoteDraft } from "@/features/sessions/draft-store";
import type { NoteAnswer, NotePayload } from "@/features/sessions/schemas";

const PAUSE_BEFORE_SENDING_MS = 800;
const TRY_AGAIN_MS = 5000;

export interface SavedNote {
  body: string;
  version: number;
}

/** Words nobody touched here follow the shared ones, so an open action line does not turn a colleague's change into a conflict. */
export function follow(draft: NoteDraft, saved: SavedNote): NoteDraft {
  const untouched = draft.body === draft.baseBody && !draft.inflight && !draft.conflict && saved.version > draft.baseVersion;
  return untouched ? { ...draft, body: saved.body, baseBody: saved.body, baseVersion: saved.version } : draft;
}

/** Work out what to send next, or null when nothing is waiting. */
export function nextPayload(draft: NoteDraft, saved: SavedNote): NotePayload | null {
  if (draft.conflict) return null;
  if (draft.inflight) return draft.inflight;
  if (!draft.finish && draft.body === saved.body) return null;
  return {
    body: draft.body,
    baseVersion: draft.baseVersion,
    finish: draft.finish,
    // Half-written lines stay on the device until the person finishes.
    lines: draft.finish === "held" ? draft.lines : [],
    nothing: draft.finish === "held" && draft.nothing,
    suggested: draft.finish === "moved" ? draft.suggested : null,
    ...(draft.finish && draft.from ? { from: draft.from } : {}),
  };
}

/** What stays on the device after an answer. Null means everything has been sent. */
export function afterAnswer(draft: NoteDraft, sent: NotePayload, answer: NoteAnswer): NoteDraft | null {
  if ("conflict" in answer) return { ...draft, inflight: null, finish: null, conflict: answer.conflict };
  const next: NoteDraft = {
    ...draft,
    baseVersion: answer.version,
    baseBody: sent.body,
    inflight: null,
    ...(sent.finish ? { finish: null, lines: [], nothing: false, suggested: null } : {}),
  };
  const empty = next.body === sent.body && !next.finish && next.lines.length === 0 && !next.nothing;
  return empty ? null : next;
}

export function useNoteDraft({
  userId,
  sessionId,
  saved: fromServer,
  failedText,
}: {
  userId: string;
  sessionId: string;
  saved: SavedNote;
  failedText: string;
}) {
  const router = useRouter();
  const key = draftKey(userId, sessionId);
  const stored = useDraft(key);
  const [confirmed, setConfirmed] = useState<SavedNote>(fromServer);
  const saved = confirmed.version > fromServer.version ? confirmed : fromServer;
  const draft = stored && follow(stored, saved);
  const [kept, setKept] = useState(true);
  /** The server said no. Until something changes, sending the same words again would not help. */
  const [refused, setRefused] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [finished, setFinished] = useState<NotePayload["finish"]>(null);
  const busy = useRef(false);

  const store = useCallback((next: NoteDraft | null) => setKept(writeDraft(key, next)), [key]);

  const edit = (patch: Partial<NoteDraft>) => {
    setError(null);
    setRefused(false);
    setFinished(null);
    const fresh: NoteDraft = {
      body: saved.body,
      baseVersion: saved.version,
      baseBody: saved.body,
      lines: [],
      nothing: false,
      suggested: null,
      finish: null,
      inflight: null,
      conflict: null,
    };
    const next = { ...follow(readDraft(key) ?? fresh, saved), ...patch };
    const nothingWaiting =
      !nextPayload(next, saved) && !next.conflict && next.lines.length === 0 && !next.nothing && !next.suggested;
    store(nothingWaiting ? null : next);
  };

  const append = (words: string) => {
    const current = readDraft(key);
    const body = current ? follow(current, saved).body : saved.body;
    edit({ body: body.trim() ? `${body.trimEnd()} ${words}` : words });
  };

  /** The chosen words are sent even when they match the shared ones, so the kept version is marked settled. */
  const settle = (body: string) => {
    if (!draft?.conflict) return;
    const baseVersion = draft.conflict.version;
    edit({
      body,
      baseVersion,
      conflict: null,
      inflight: { body, baseVersion, finish: null, lines: [], nothing: false, suggested: null },
    });
  };

  const send = useCallback(async () => {
    const onDevice = readDraft(key);
    const current = onDevice && follow(onDevice, saved);
    const payload = current ? nextPayload(current, saved) : null;
    if (!current || !payload || busy.current || !navigator.onLine) return;
    busy.current = true;
    store({ ...current, inflight: payload });
    try {
      const response = await fetch(`/api/sessions/${sessionId}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const latest = readDraft(key) ?? current;
      if (response.ok) {
        const answer = (await response.json()) as NoteAnswer;
        store(afterAnswer(latest, payload, answer));
        if ("version" in answer) {
          setConfirmed({ body: payload.body, version: answer.version });
          setNotice(answer.notice ?? null);
          if (payload.finish) {
            setFinished(payload.finish);
            router.refresh();
          }
        }
      } else if (response.status < 500) {
        // Refused, so sending it again would not help. The words stay here for the person to fix.
        const answer = (await response.json()) as { error?: string };
        store({ ...latest, inflight: null, finish: null });
        setError(answer.error ?? failedText);
        setRefused(true);
      }
    } catch {
      // No answer: the same payload goes again when the connection is back.
    } finally {
      busy.current = false;
    }
  }, [failedText, key, router, saved, sessionId, store]);

  const waiting = draft && !refused ? nextPayload(draft, saved) : null;
  const waitingText = waiting ? JSON.stringify(waiting) : null;
  const finishing = Boolean(draft?.finish);
  useEffect(() => {
    if (!waitingText) return;
    const first = setTimeout(() => void send(), finishing ? 0 : PAUSE_BEFORE_SENDING_MS);
    const again = setInterval(() => void send(), TRY_AGAIN_MS);
    const now = () => void send();
    window.addEventListener("online", now);
    return () => {
      clearTimeout(first);
      clearInterval(again);
      window.removeEventListener("online", now);
    };
  }, [waitingText, finishing, send]);

  return {
    body: draft?.body ?? saved.body,
    lines: draft?.lines ?? [],
    nothing: draft?.nothing ?? false,
    conflict: draft?.conflict ?? null,
    waiting: waiting !== null,
    finishing: draft?.finish ?? null,
    finished,
    kept,
    refused,
    error,
    setError,
    notice,
    edit,
    append,
    settle,
  };
}
