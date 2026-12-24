"use client";

import { Button } from "@/components/ui/Button";
import { Message } from "@/components/ui/Message";
import styles from "@/components/ui/ui.module.css";
import type { useNoteDraft } from "@/features/sessions/use-note-draft";
import type { Dictionary } from "@/i18n/en";

type Note = ReturnType<typeof useNoteDraft>;

export function SaveStatus({ note, text }: { note: Note; text: Dictionary["room"] }) {
  const onDevice = note.waiting || note.error !== null || note.conflict !== null;
  return (
    <p role="status" className="muted-text">
      {!note.kept ? text.storageBlocked : onDevice ? text.savedDevice : note.body ? text.saved : null}
    </p>
  );
}

/** Two people changed the same notes. Nothing is thrown away until someone chooses. `alone` when it is all the page shows. */
export function NoteConflict({ note, text, alone = false }: { note: Note; text: Dictionary["room"]; alone?: boolean }) {
  const { conflict } = note;
  if (!conflict) return null;
  const [Title, Part] = alone ? (["h1", "h2"] as const) : (["h2", "h3"] as const);
  return (
    <section className="stack-12" aria-label={text.conflictTitle}>
      <Title>{text.conflictTitle}</Title>
      <Message tone="warning">{text.conflictBody}</Message>
      <Part className={styles.entryTitle}>{text.theirs}</Part>
      <p className={styles.userText}>{conflict.body}</p>
      <Part className={styles.entryTitle}>{text.mine}</Part>
      <p className={styles.userText}>{note.body}</p>
      <div className="row-wrap">
        <Button variant="secondary" onClick={() => note.settle(conflict.body)}>
          {text.keepTheirs}
        </Button>
        <Button variant="secondary" onClick={() => note.settle(note.body)}>
          {text.keepMine}
        </Button>
        <Button variant="secondary" onClick={() => note.settle(`${conflict.body}\n\n${note.body}`)}>
          {text.keepBoth}
        </Button>
      </div>
    </section>
  );
}
