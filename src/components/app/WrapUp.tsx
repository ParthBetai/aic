"use client";

import { useEffect, useRef, useState } from "react";
import { NoteConflict, SaveStatus } from "@/components/app/NoteStatus";
import { Speak, type SpeakProps } from "@/components/app/Speak";
import { Button } from "@/components/ui/Button";
import { AppLink } from "@/components/ui/AppLink";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { CheckboxField, TextAreaField, TextField } from "@/components/ui/Field";
import { Message } from "@/components/ui/Message";
import styles from "@/components/ui/ui.module.css";
import type { Participant } from "@/features/sessions/repo";
import type { RecordedOutcome } from "@/features/sessions/schemas";
import { isBlank, missingIn } from "@/features/sessions/draft-store";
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
  outcome: RecordedOutcome;
  people: ReadonlyArray<Participant>;
  speech: SpeakProps["speech"];
  dict: Pick<Dictionary, "wrapUp" | "room" | "errors" | "page" | "speech" | "brand">;
}

export function WrapUp({ userId, userName, sessionId, saved, alreadyShared, outcome, people, speech, dict }: WrapUpProps) {
  const text = dict.wrapUp;
  const ready = useReady();
  const note = useNoteDraft({ userId, sessionId, saved, failedText: dict.errors.notSaved });
  const [step, setStep] = useState<Step>("met");
  // As it was when the page opened: someone else sharing meanwhile must not hide what is being written here.
  const [sharedBefore] = useState(alreadyShared);
  const [when, setWhen] = useState({ date: "", time: "" });
  const [speaking, setSpeaking] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  /** After a failed press, each empty part says so itself. */
  const [tried, setTried] = useState(false);
  const line = note.lines[0];
  /** Written in the session room, which shares these notes. They are changed there. */
  const others = note.lines.slice(1).filter((other) => !isBlank(other));
  const nothing = note.nothing && others.length === 0;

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
      <div className="stack-40" aria-live="polite">
        <h2 ref={heading} tabIndex={-1}>
          {fill(thanks, { name: userName })}
        </h2>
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
    note.edit({ lines: note.lines.map((other, index) => (index === 0 ? { ...other, ...patch } : other)) });
  };
  const share = () => {
    const lines = nothing ? [] : note.lines.filter((other) => !isBlank(other));
    const missing = line && lines.includes(line) ? missingIn(line) : null;
    setTried(missing !== null);
    if (missing) {
      note.setError(null);
      const first = { action: "wrap-action", ownerId: `wrap-owner-${people[0]?.id}`, dueOn: "wrap-due" }[missing];
      document.getElementById(first)?.focus();
    } else if (lines.some((other) => missingIn(other))) note.setError(dict.errors.actionUnfinished);
    else if (lines.length === 0 && !nothing) note.setError(dict.errors.actionNeeded);
    else note.edit({ lines, finish: "held", from: outcome });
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
  const missing = (part: "action" | "ownerId" | "dueOn") =>
    tried && line && !isBlank(line) && !line[part].trim() ? { error: dict.errors.required } : {};
  const error = note.error ? <Message tone="error">{note.error}</Message> : null;

  // Someone who is speaking finishes first. What they say goes into their own version.
  if (note.conflict && !speaking) return <NoteConflict note={note} text={dict.room} alone />;

  if (step === "met") {
    return (
      <div className="stack-40">
        <div className="stack-8">
          <p className="muted-text">{fill(text.step, { n: 1 })}</p>
          <h2>{text.met}</h2>
        </div>
        {error}
        <div className="stack-16">
          <Button size="large" disabled={!ready} onClick={go("how")}>
            {text.metYes}
          </Button>
          <Button size="large" variant="secondary" disabled={!ready} onClick={() => note.edit({ finish: "missed", from: outcome })}>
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
      <div className="stack-40">
        <div className="stack-8">
          <h2 ref={heading} tabIndex={-1}>
            {text.movedTitle}
          </h2>
          <p>{text.movedIntro}</p>
        </div>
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
      <div className="stack-40">
        <div className="stack-8">
          <p className="muted-text">{fill(text.step, { n: 2 })}</p>
          <h2 ref={heading} tabIndex={-1}>
            {text.how}
          </h2>
        </div>
        <div className="stack-4">
          <TextAreaField
            id="note-body"
            label={dict.room.notes}
            hint={`${text.howHint} ${dict.room.notesHint}`}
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
    <div className="stack-40">
      <div className="stack-8">
        <p className="muted-text">{fill(text.step, { n: 3 })}</p>
        <h2 ref={heading} tabIndex={-1}>
          {text.nextTitle}
        </h2>
      </div>
      {nothing ? null : (
        <>
          <TextField
            id="wrap-action"
            label={text.whatNext}
            hint={text.whatNextHint}
            maxLength={500}
            value={line?.action ?? ""}
            {...missing("action")}
            onChange={(event) => setLine({ action: event.target.value })}
          />
          <div role="group" aria-labelledby="wrap-owner" aria-describedby={missing("ownerId").error ? "wrap-owner-error" : undefined} className="stack-12">
            <p id="wrap-owner" className={styles.label}>
              {text.who}
            </p>
            {people.map((person) => (
              <Button
                key={person.id}
                id={`wrap-owner-${person.id}`}
                size="large"
                variant="secondary"
                className={styles.choice ?? ""}
                aria-pressed={line?.ownerId === person.id}
                onClick={() => setLine({ ownerId: person.id })}
              >
                {person.id === userId ? `${person.name} (${dict.page.you})` : person.name}
              </Button>
            ))}
            {missing("ownerId").error ? (
              <p id="wrap-owner-error" role="alert" className={styles.fieldError}>
                {dict.errors.required}
              </p>
            ) : null}
          </div>
          <TextField
            id="wrap-due"
            type="date"
            label={dict.room.due}
            value={line?.dueOn ?? ""}
            {...missing("dueOn")}
            onChange={(event) => setLine({ dueOn: event.target.value })}
          />
        </>
      )}
      {others.length > 0 ? (
        <div className={`stack-8 ${styles.userText}`}>
          <p>{text.alsoAgreed}</p>
          <ul>
            {others.map((other) => (
              <li key={other.id}>{other.action.trim() || text.noWords}</li>
            ))}
          </ul>
          <p>
            <AppLink href={`/sessions/${sessionId}`}>{text.changeOthers}</AppLink>
          </p>
        </div>
      ) : (
        <CheckboxField
          id="wrap-nothing"
          label={dict.room.nothing}
          checked={note.nothing}
          onChange={(event) => note.edit({ nothing: event.target.checked })}
        />
      )}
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
