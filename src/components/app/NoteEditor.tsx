"use client";

import { useState } from "react";
import { NoteConflict, SaveStatus } from "@/components/app/NoteStatus";
import { Speak, type SpeakProps } from "@/components/app/Speak";
import { Button } from "@/components/ui/Button";
import { CheckboxField, TextAreaField, TextField } from "@/components/ui/Field";
import { Message } from "@/components/ui/Message";
import { SelectField } from "@/components/ui/SelectField";
import styles from "@/components/ui/ui.module.css";
import type { Participant } from "@/features/sessions/repo";
import { isBlank, missingIn } from "@/features/sessions/draft-store";
import type { ActionLine, RecordedOutcome } from "@/features/sessions/schemas";
import { useNoteDraft, type SavedNote } from "@/features/sessions/use-note-draft";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { istDay } from "@/lib/format";
import { useReady } from "@/lib/use-ready";

export interface NoteEditorProps {
  userId: string;
  sessionId: string;
  startsAt: string;
  saved: SavedNote;
  /** It has not started: finishing is not the next thing to do. */
  isEarly: boolean;
  hasActions: boolean;
  alreadyShared: boolean;
  outcome: RecordedOutcome;
  people: ReadonlyArray<Participant>;
  speech: SpeakProps["speech"];
  dict: Pick<Dictionary, "room" | "errors" | "page" | "common" | "speech" | "brand">;
}

export function NoteEditor({
  userId,
  sessionId,
  startsAt,
  saved,
  isEarly,
  hasActions,
  alreadyShared,
  outcome,
  people,
  speech,
  dict,
}: NoteEditorProps) {
  const text = dict.room;
  const ready = useReady();
  const note = useNoteDraft({ userId, sessionId, saved, failedText: dict.errors.notSaved });
  const [speaking, setSpeaking] = useState(false);
  const [filledIn, setFilledIn] = useState(false);
  /** After a failed press, each empty part says so itself. */
  const [tried, setTried] = useState(false);
  const locked = !ready || note.finishing !== null;

  const setLine = (id: string, patch: Partial<ActionLine>) =>
    note.edit({ lines: note.lines.map((line) => (line.id === id ? { ...line, ...patch } : line)) });
  const addLine = () =>
    note.edit({ lines: [...note.lines, { id: crypto.randomUUID(), action: "", ownerId: "", dueOn: "" }] });

  const addWords: SpeakProps["onWords"] = (words, suggest) => {
    note.append(words);
    const suggested = suggest?.(words, people, istDay(new Date()));
    if (!suggested?.ownerId && !suggested?.dueOn) return;
    note.edit({ lines: [...note.lines, { id: crypto.randomUUID(), ...suggested }], nothing: false });
    setFilledIn(true);
  };

  // Checked here as well as on the server, because offline there is nobody else to ask.
  const finish = () => {
    const lines = note.lines.filter((line) => !isBlank(line));
    const unfinished = lines.find((line) => missingIn(line));
    const problem =
      new Date(startsAt) > new Date()
        ? dict.errors.session_not_started
        : !note.body.trim()
          ? dict.errors.notesNeeded
          : unfinished
            ? dict.errors.actionUnfinished
            : lines.length === 0 && !hasActions && !note.nothing
              ? dict.errors.actionNeeded
              : null;
    setTried(problem !== null);
    if (!problem) note.edit({ lines, finish: "held", from: outcome });
    else note.setError(problem);
    if (problem && unfinished) {
      const part = { action: "action", ownerId: "owner", dueOn: "due" }[missingIn(unfinished) ?? "action"];
      document.getElementById(`${part}-${unfinished.id}`)?.focus();
    }
  };
  const missing = (line: ActionLine, part: "action" | "ownerId" | "dueOn") =>
    tried && !isBlank(line) && !line[part].trim() ? { error: dict.errors.required } : {};
  // Someone who is speaking finishes first. What they say goes into their own version.
  const settling = note.conflict !== null && !speaking;

  return (
    <div className="stack-40">
      {settling ? (
        <NoteConflict note={note} text={text} />
      ) : (
        <>
          <div className="stack-4">
            <TextAreaField
              id="note-body"
              label={text.notes}
              hint={text.notesHint}
              rows={12}
              maxLength={20_000}
              readOnly={!ready}
              value={note.body}
              onChange={(event) => note.edit({ body: event.target.value })}
            />
            <SaveStatus note={note} text={text} />
          </div>
          <Speak speech={speech} disabled={locked} onWords={addWords} onBusy={setSpeaking} dict={dict} />

          <fieldset className={styles.fieldset} disabled={locked}>
            <legend className={styles.legend}>{text.agreed}</legend>
            <div className="stack-24">
              {filledIn && note.lines.length > 0 ? <p role="status">{dict.speech.actionAdded}</p> : null}
              {note.lines.map((line, index) => (
                <div key={line.id} role="group" aria-label={fill(text.action, { n: index + 1 })} className="stack-24">
                  <TextField
                    id={`action-${line.id}`}
                    label={fill(text.action, { n: index + 1 })}
                    maxLength={500}
                    value={line.action}
                    {...missing(line, "action")}
                    onChange={(event) => setLine(line.id, { action: event.target.value })}
                  />
                  <div className={styles.formGrid}>
                    <SelectField
                      id={`owner-${line.id}`}
                      label={text.owner}
                      options={[
                        { value: "", label: dict.page.chooseOne },
                        ...people.map((person) => ({ value: person.id, label: person.name })),
                      ]}
                      value={line.ownerId}
                      {...missing(line, "ownerId")}
                      onChange={(event) => setLine(line.id, { ownerId: event.target.value })}
                    />
                    <TextField
                      id={`due-${line.id}`}
                      type="date"
                      label={text.due}
                      value={line.dueOn}
                      {...missing(line, "dueOn")}
                      onChange={(event) => setLine(line.id, { dueOn: event.target.value })}
                    />
                  </div>
                  <div>
                    <Button
                      variant="ghost"
                      onClick={() => note.edit({ lines: note.lines.filter((other) => other.id !== line.id) })}
                    >
                      {fill(text.removeAction, { n: index + 1 })}
                    </Button>
                  </div>
                </div>
              ))}
              <div>
                <Button variant="secondary" onClick={addLine}>
                  {text.addAction}
                </Button>
              </div>
              {hasActions || note.lines.length > 0 ? null : (
                <CheckboxField
                  id="nothing"
                  label={text.nothing}
                  checked={note.nothing}
                  onChange={(event) => note.edit({ nothing: event.target.checked })}
                />
              )}
            </div>
          </fieldset>

          {note.error ? <Message tone="error">{note.error}</Message> : null}
          {note.finishing ? <Message tone="warning">{text.finishWaiting}</Message> : null}
          {note.notice ? <Message tone="warning">{note.notice}</Message> : null}
          {note.finished === "held" && !note.notice && !note.error ? <Message tone="success">{text.shared}</Message> : null}
          <div>
            <Button variant={isEarly ? "secondary" : "primary"} onClick={finish} disabled={locked || speaking}>
              {alreadyShared ? text.finishMore : text.finish}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
