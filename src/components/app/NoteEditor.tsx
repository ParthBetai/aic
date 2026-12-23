"use client";

import { useState, useSyncExternalStore } from "react";
import { NoteConflict, SaveStatus } from "@/components/app/NoteStatus";
import { Speak, type SpeakProps } from "@/components/app/Speak";
import { Button } from "@/components/ui/Button";
import { CheckboxField, TextAreaField, TextField } from "@/components/ui/Field";
import { Message } from "@/components/ui/Message";
import { SelectField } from "@/components/ui/SelectField";
import styles from "@/components/ui/ui.module.css";
import type { Participant } from "@/features/sessions/repo";
import type { ActionLine } from "@/features/sessions/schemas";
import { suggestAction } from "@/features/sessions/suggest-action";
import { useNoteDraft, type SavedNote } from "@/features/sessions/use-note-draft";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { istDay } from "@/lib/format";

const noSubscription = () => () => undefined;
/** False until the page can keep what is typed, so nothing typed early is lost. */
export const useReady = () => useSyncExternalStore(noSubscription, () => true, () => false);

export interface NoteEditorProps {
  userId: string;
  sessionId: string;
  startsAt: string;
  saved: SavedNote;
  hasActions: boolean;
  alreadyShared: boolean;
  people: ReadonlyArray<Participant>;
  speech: SpeakProps["speech"];
  dict: Pick<Dictionary, "room" | "errors" | "page" | "common" | "speech" | "brand">;
}

const isBlank = (line: ActionLine) => !line.action.trim() && !line.dueOn && !line.ownerId;

export function NoteEditor({
  userId,
  sessionId,
  startsAt,
  saved,
  hasActions,
  alreadyShared,
  people,
  speech,
  dict,
}: NoteEditorProps) {
  const text = dict.room;
  const ready = useReady();
  const note = useNoteDraft({ userId, sessionId, saved, failedText: dict.errors.notSaved });
  const [speaking, setSpeaking] = useState(false);
  const [filledIn, setFilledIn] = useState(false);
  const locked = !ready || note.finishing !== null;

  const setLine = (id: string, patch: Partial<ActionLine>) =>
    note.edit({ lines: note.lines.map((line) => (line.id === id ? { ...line, ...patch } : line)) });
  const addLine = () =>
    note.edit({ lines: [...note.lines, { id: crypto.randomUUID(), action: "", ownerId: "", dueOn: "" }] });

  const addWords = (words: string) => {
    note.append(words);
    const suggested = suggestAction(words, people, istDay(new Date()));
    if (!suggested.ownerId && !suggested.dueOn) return;
    note.edit({ lines: [...note.lines, { id: crypto.randomUUID(), ...suggested }], nothing: false });
    setFilledIn(true);
  };

  // Checked here as well as on the server, because offline there is nobody else to ask.
  const finish = () => {
    const lines = note.lines.filter((line) => !isBlank(line));
    const unfinished = lines.some((line) => !line.action.trim() || !line.ownerId || !line.dueOn);
    const problem =
      new Date(startsAt) > new Date()
        ? dict.errors.session_not_started
        : !note.body.trim()
          ? dict.errors.notesNeeded
          : unfinished
            ? dict.errors.required
            : lines.length === 0 && !hasActions && !note.nothing
              ? dict.errors.actionNeeded
              : null;
    if (problem) note.setError(problem);
    else note.edit({ lines, finish: "held" });
  };

  return (
    <div className="stack-24">
      <NoteConflict note={note} text={text} />
      {note.conflict ? null : (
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
            {filledIn && note.lines.length > 0 ? <p role="status">{dict.speech.actionAdded}</p> : null}
            {note.lines.map((line, index) => (
              <div key={line.id} role="group" aria-label={fill(text.action, { n: index + 1 })} className="stack-12">
                <TextField
                  id={`action-${line.id}`}
                  label={fill(text.action, { n: index + 1 })}
                  maxLength={500}
                  value={line.action}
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
                    onChange={(event) => setLine(line.id, { ownerId: event.target.value })}
                  />
                  <TextField
                    id={`due-${line.id}`}
                    type="date"
                    label={text.due}
                    value={line.dueOn}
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
          </fieldset>

          {note.error ? <Message tone="error">{note.error}</Message> : null}
          {note.finishing ? <Message tone="warning">{text.finishWaiting}</Message> : null}
          {note.notice ? <Message tone="warning">{note.notice}</Message> : null}
          {note.finished === "held" && !note.notice ? <Message tone="success">{text.shared}</Message> : null}
          <div>
            <Button onClick={finish} disabled={locked || speaking}>
              {alreadyShared ? text.finishMore : text.finish}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
