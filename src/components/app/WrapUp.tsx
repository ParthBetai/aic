"use client";

import { useEffect, useRef, useState } from "react";
import { NoteConflict, SaveStatus } from "@/components/app/NoteStatus";
import { Speak, type SpeakProps } from "@/components/app/Speak";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { CheckboxField, TextAreaField, TextField } from "@/components/ui/Field";
import { Message } from "@/components/ui/Message";
import styles from "@/components/ui/ui.module.css";
import type { Participant } from "@/features/sessions/repo";
import { suggestAction } from "@/features/sessions/suggest-action";
import { useNoteDraft, type SavedNote } from "@/features/sessions/use-note-draft";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { istDay } from "@/lib/format";
import { useReady } from "@/lib/use-ready";

type Step = "met" | "moved" | "how" | "who";

export interface WrapUpProps {
  userId: string;
  userName: string;
  sessionId: string;
  saved: SavedNote;
  alreadyShared: boolean;
  people: ReadonlyArray<Participant>;
  speech: SpeakProps["speech"];
  dict: Pick<Dictionary, "wrapUp" | "room" | "errors" | "page" | "speech" | "brand">;
}

export function WrapUp({ userId, userName, sessionId, saved, alreadyShared, people, speech, dict }: WrapUpProps) {
  const text = dict.wrapUp;
  const ready = useReady();
  const note = useNoteDraft({ userId, sessionId, saved, failedText: dict.errors.notSaved });
  const [step, setStep] = useState<Step>("met");
  // As it was when the page opened: someone else sharing meanwhile must not hide what is being written here.
  const [sharedBefore] = useState(alreadyShared);
  const [when, setWhen] = useState({ date: "", time: "" });
  const [speaking, setSpeaking] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const line = note.lines[0];

  const unsent = note.waiting || note.lines.length > 0;
  const done = note.finished ?? note.finishing ?? (sharedBefore && !unsent ? "held" : null);
  // Each step replaces the last, so the new question takes the focus and is read out.
  useEffect(() => {
    if (step !== "met" || done) heading.current?.focus();
  }, [step, done]);

  if (done) {
    const thanks = note.finishing
      ? text.thanksWaiting
      : { held: text.thanksShared, missed: text.thanksMissed, moved: text.thanksMoved }[done];
    return (
      <div className="stack-24">
        <h1 ref={heading} tabIndex={-1}>
          {fill(thanks, { name: userName })}
        </h1>
        {note.notice ? <Message tone="warning">{note.notice}</Message> : null}
        <div>
          <ButtonLink href="/sessions">{text.backToSessions}</ButtonLink>
        </div>
      </div>
    );
  }

  const toWho = () => {
    if (!note.body.trim()) {
      note.setError(dict.errors.notesNeeded);
      return;
    }
    if (!line) {
      note.edit({ lines: [{ id: crypto.randomUUID(), ...suggestAction(note.body, people, istDay(new Date())) }] });
    }
    setStep("who");
  };
  const setLine = (patch: Partial<NonNullable<typeof line>>) => {
    if (line) note.edit({ lines: [{ ...line, ...patch }] });
  };
  const share = () => {
    if (note.nothing) note.edit({ lines: [], finish: "held" });
    else if (!line?.action.trim() || !line.ownerId || !line.dueOn) note.setError(dict.errors.actionNeeded);
    else note.edit({ finish: "held" });
  };
  const suggest = () => {
    if (!when.date || !when.time) note.setError(dict.errors.badDate);
    else note.edit({ suggested: when, finish: "moved" });
  };
  const go = (next: Step) => () => {
    note.setError(null);
    setStep(next);
  };
  const back = (to: Step) => (
    <Button variant="secondary" size="large" disabled={speaking} onClick={go(to)}>
      {text.back}
    </Button>
  );
  const error = note.error ? <Message tone="error">{note.error}</Message> : null;

  if (note.conflict) return <NoteConflict note={note} text={dict.room} alone />;

  if (step === "met") {
    return (
      <div className="stack-24">
        <p className="muted-text">{fill(text.step, { n: 1 })}</p>
        <h1>{text.met}</h1>
        {error}
        <div className="stack-12">
          <Button size="large" disabled={!ready} onClick={go("how")}>
            {text.metYes}
          </Button>
          <Button size="large" variant="secondary" disabled={!ready} onClick={() => note.edit({ finish: "missed" })}>
            {text.metNo}
          </Button>
          <Button size="large" variant="secondary" disabled={!ready} onClick={go("moved")}>
            {text.metMoved}
          </Button>
        </div>
      </div>
    );
  }

  if (step === "moved") {
    return (
      <div className="stack-24">
        <h1 ref={heading} tabIndex={-1}>
          {text.movedTitle}
        </h1>
        <p>{text.movedIntro}</p>
        <div className={styles.formGrid}>
          <TextField
            id="suggested-date"
            type="date"
            label={dict.page.dateLabel}
            value={when.date}
            onChange={(event) => setWhen({ ...when, date: event.target.value })}
          />
          <TextField
            id="suggested-time"
            type="time"
            label={dict.page.timeLabel}
            value={when.time}
            onChange={(event) => setWhen({ ...when, time: event.target.value })}
          />
        </div>
        {error}
        <div className="row-wrap">
          <Button size="large" onClick={suggest}>
            {text.movedSend}
          </Button>
          {back("met")}
        </div>
      </div>
    );
  }

  if (step === "how") {
    return (
      <div className="stack-24">
        <p className="muted-text">{fill(text.step, { n: 2 })}</p>
        <h1 ref={heading} tabIndex={-1}>
          {text.how}
        </h1>
        <div className="stack-4">
          <TextAreaField
            id="note-body"
            label={dict.room.notes}
            hint={text.howHint}
            rows={8}
            maxLength={20_000}
            value={note.body}
            onChange={(event) => note.edit({ body: event.target.value })}
          />
          <SaveStatus note={note} text={dict.room} />
        </div>
        <Speak speech={speech} size="large" onWords={note.append} onBusy={setSpeaking} dict={dict} />
        {error}
        <div className="row-wrap">
          <Button size="large" disabled={speaking} onClick={toWho}>
            {text.next}
          </Button>
          {back("met")}
        </div>
      </div>
    );
  }

  return (
    <div className="stack-24">
      <p className="muted-text">{fill(text.step, { n: 3 })}</p>
      <h1 ref={heading} tabIndex={-1}>
        {text.who}
      </h1>
      {note.nothing ? null : (
        <>
          <TextField
            id="wrap-action"
            label={text.whatNext}
            hint={text.whatNextHint}
            maxLength={500}
            value={line?.action ?? ""}
            onChange={(event) => setLine({ action: event.target.value })}
          />
          <div role="group" aria-label={text.who} className="stack-12">
            {people.map((person) => (
              <Button
                key={person.id}
                size="large"
                variant="secondary"
                className={styles.choice ?? ""}
                aria-pressed={line?.ownerId === person.id}
                onClick={() => setLine({ ownerId: person.id })}
              >
                {person.id === userId ? `${person.name} (${dict.page.you})` : person.name}
              </Button>
            ))}
          </div>
          <TextField
            id="wrap-due"
            type="date"
            label={dict.room.due}
            value={line?.dueOn ?? ""}
            onChange={(event) => setLine({ dueOn: event.target.value })}
          />
        </>
      )}
      <CheckboxField
        id="wrap-nothing"
        label={dict.room.nothing}
        checked={note.nothing}
        onChange={(event) => note.edit({ nothing: event.target.checked })}
      />
      {error}
      <div className="row-wrap">
        <Button size="large" onClick={share}>
          {dict.room.finish}
        </Button>
        {back("how")}
      </div>
    </div>
  );
}
