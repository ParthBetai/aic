"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import styles from "@/components/app/journeys.module.css";
import { AppLink } from "@/components/ui/AppLink";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Icon } from "@/components/ui/Icon";
import { Initials } from "@/components/ui/Initials";
import { Panel } from "@/components/ui/Panel";
import { Tag } from "@/components/ui/Tag";
import type { Board, BoardRow, Change, Deed, Task } from "@/features/journeys/board";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { postJson } from "@/lib/post-json";

export interface JourneyBoardProps {
  board: Board;
  tasks: ReadonlyArray<Task>;
  names: Record<Task, string>;
  labels: Dictionary["journeys"];
  about: Pick<Dictionary["panels"], "choose" | "only" | "mentorsOf" | "steps">;
  undoLabel: string;
  failedText: string;
}

interface Line {
  id: string;
  path: string;
  isLate: boolean;
}

/** The startups on the left. Beside them, for the chosen one, the people who help it and under those what to do next. */
export function JourneyBoard({ board, tasks, names, labels, about, undoLabel, failedText }: JourneyBoardProps) {
  const router = useRouter();
  const area = useRef<HTMLDivElement>(null);
  const told = useRef<HTMLParagraphElement>(null);
  const [chosen, setChosen] = useState(board.startups[0]?.id);
  const [lines, setLines] = useState<ReadonlyArray<Line>>([]);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; undo?: Change } | null>(null);

  const startup = board.startups.find((row) => row.id === chosen) ?? board.startups[0];
  const mentors = board.mentors.filter((row) => row.startupId === startup?.id);
  const steps = board.steps.filter((row) => row.startupId === startup?.id);

  // The row that was acted on may be gone, so focus moves to what was said about it.
  useEffect(() => {
    if (said) told.current?.focus();
  }, [said]);

  // Lines from the startup to those who help it. They say in a picture what the headings say, so they come once the rows have their places.
  useEffect(() => {
    const box = area.current;
    if (!box) return;
    const draw = () => {
      const home = box.getBoundingClientRect();
      const at = (id: string, part = "") => box.querySelector(`[data-row="${id}"]${part}`)?.getBoundingClientRect();
      setLines(
        board.mentors.flatMap((row): Line[] => {
          const [from, to] = [row.from ? at(row.from) : undefined, at(row.id, " > :first-child")];
          // Under each other on a narrow screen: no lines there.
          if (!from || !to || to.left <= from.right) return [];
          // As high as the middle of a circle in its row, so that the line to the first mentor is straight.
          const [x1, y1] = [from.right - home.left + 8, from.top + 20 - home.top];
          const [x2, y2] = [to.left - home.left - 8, to.top + to.height / 2 - home.top];
          const path = Math.abs(y1 - y2) < 3 ? `M${x1} ${y1}H${x2}` : `M${x1} ${y1}H${(x1 + x2) / 2}V${y2}H${x2}`;
          return [{ id: row.id, isLate: row.late, path }];
        })
      );
    };
    const watch = new ResizeObserver(draw);
    watch.observe(box);
    return () => watch.disconnect();
  }, [board, startup?.id]);

  const send = async ({ url, body }: Change, then: { text: string; undo?: Change } | null) => {
    setBusy(true);
    const answer = await postJson(url, body, failedText);
    setBusy(false);
    // A saved change can still come with bad news, such as an email that did not go out. A failed undo may be tried again.
    if (answer.error) setSaid({ text: answer.error, ...(then ? {} : { undo: { url, body } }) });
    else setSaid(then ? { ...then, text: answer.notice ?? then.text } : { text: labels.undone });
    // After a refusal too: someone else may have been quicker.
    router.refresh();
  };
  const buttonFor = (task: Task, row: BoardRow, deed: Deed, variant: "primary" | "secondary" | "ghost") => {
    const label = fill(labels.pair, { task: names[task], title: row.title });
    return "href" in deed ? (
      <ButtonLink key={task} href={deed.href} variant={variant} aria-label={label}>
        {names[task]}
      </ButtonLink>
    ) : (
      <Button
        key={task}
        variant={variant}
        disabled={busy}
        aria-label={label}
        onClick={() => void send(deed, { text: deed.said, ...(deed.undo ? { undo: deed.undo } : {}) })}
      >
        {names[task]}
      </Button>
    );
  };
  const deedsOf = (row: BoardRow) => tasks.flatMap((task): [Task, Deed][] => (row.deeds[task] ? [[task, row.deeds[task]]] : []));
  // One strong button: the first thing there is to do.
  const urgent = steps.find((row) => deedsOf(row).length > 0)?.id;
  const rowOf = (row: BoardRow) => (
    <li key={row.id} data-row={row.id} className={styles.row}>
      {row.person ? (
        <Initials name={row.person} />
      ) : (
        <span className={styles.missing}>
          <Icon name="plus" />
        </span>
      )}
      <div className={styles.words}>
        <p>{row.href ? <AppLink href={row.href}>{row.title}</AppLink> : row.title}</p>
        {row.late || row.detail ? (
          <p>
            {row.late ? <Tag tone="attention">{labels.late}</Tag> : null} {row.detail}
          </p>
        ) : null}
      </div>
      <div className={styles.buttons}>
        {deedsOf(row).map(([task, deed], index) =>
          // What only leads somewhere is an underlined word. What does something has a box.
          buttonFor(task, row, deed, index > 0 && "href" in deed ? "ghost" : index === 0 && row.id === urgent ? "primary" : "secondary")
        )}
      </div>
    </li>
  );

  const choose = (id: string) => {
    setChosen(id);
    setSaid(null);
    // In a long list, and on a phone, the boxes that change can be out of sight. Then the reader goes there too.
    const heading = document.getElementById("mentors-heading");
    const next = heading?.closest("section");
    const top = next?.getBoundingClientRect().top ?? 0;
    if (top >= 0 && top < window.innerHeight * 0.7) return;
    const isCalm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    next?.scrollIntoView({ behavior: isCalm ? "auto" : "smooth" });
    if (heading) heading.tabIndex = -1;
    heading?.focus({ preventScroll: true });
  };

  if (!startup) return null;
  const isOnly = board.startups.length === 1;
  return (
    <div ref={area} className={styles.board}>
      <Panel id="choose" title={isOnly ? labels.only : labels.choose} about={isOnly ? about.only : about.choose}>
        <ul className={`${styles.list} ${styles.choices}`}>
          {board.startups.map((row) => (
            <li key={row.id}>
              {isOnly ? (
                <Link href={`/startups/${row.id}`} data-row={row.id} className={`${styles.startup} ${styles.on}`}>
                  <strong>{row.title}</strong>
                  <span>{row.detail}</span>
                </Link>
              ) : (
                <button
                  type="button"
                  data-row={row.id}
                  className={`${styles.startup} ${row.id === startup.id ? styles.on : ""}`}
                  aria-pressed={row.id === startup.id}
                  onClick={() => choose(row.id)}
                >
                  <strong>{row.title}</strong>
                  <span>{row.detail}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel id="mentors" title={fill(labels.mentorsOf, { startup: startup.title })} about={about.mentorsOf}>
        {mentors.length > 0 ? <ul className={styles.list}>{mentors.map(rowOf)}</ul> : <p>{labels.noMentors}</p>}
        <div className={styles.buttons}>{deedsOf(startup).map(([task, deed]) => buttonFor(task, startup, deed, "ghost"))}</div>
      </Panel>
      <Panel id="steps" title={fill(labels.steps, { startup: startup.title })} about={about.steps}>
        <div className={said ? styles.told : styles.silent}>
          <p ref={told} tabIndex={-1} role="status">
            {said?.text}
          </p>
          {said?.undo ? (
            <Button variant="secondary" disabled={busy} onClick={() => said.undo && void send(said.undo, null)}>
              {undoLabel}
            </Button>
          ) : null}
        </div>
        {steps.length > 0 ? <ul className={styles.list}>{steps.map(rowOf)}</ul> : <p>{labels.noSteps}</p>}
        {isOnly ? null : (
          <div className={styles.buttons}>
            <ButtonLink href={`/startups/${startup.id}`} variant="ghost">
              {fill(labels.open, { startup: startup.title })}
            </ButtonLink>
          </div>
        )}
      </Panel>
      <svg className={styles.lines} aria-hidden="true">
        {lines.map((line) => (
          <path key={line.id} d={line.path} className={line.isLate ? styles.late : undefined} />
        ))}
      </svg>
    </div>
  );
}
