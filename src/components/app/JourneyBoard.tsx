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
  /** Where it leaves the words of a mentor. */
  dot?: { cx: number; cy: number };
}

/** Lines from the chosen startup to those who help it, and from them to what they do next. They say in a picture what the headings say. */
function linesOf(box: HTMLElement, board: Board, startupId: string): Line[] {
  // Only there do the three parts stand side by side.
  if (!window.matchMedia("(min-width: 1240px)").matches) return [];
  const home = box.getBoundingClientRect();
  const places = (parts: string) =>
    [...box.querySelectorAll(parts)].map((part) => {
      const { left, right, top, bottom } = part.getBoundingClientRect();
      return { left: left - home.left, right: right - home.left, top: top - home.top, bottom: bottom - home.top, y: (top + bottom) / 2 - home.top };
    });
  const circle = (id: string) => places(`[data-row="${id}"] > :first-child`)[0];
  // Lines from one place part together, and only behind the words that one of them passes on its way up or down.
  const fan = (x: number, y: number, rows: BoardRow[], words: ReturnType<typeof places>) => {
    const ends = rows.flatMap((row) => {
      const at = circle(row.id);
      return at ? [{ row, x: at.left - 8, y: at.y }] : [];
    });
    const [high, low] = [Math.min(y, ...ends.map((end) => end.y)), Math.max(y, ...ends.map((end) => end.y))];
    const passed = words.filter(({ top, bottom }) => Math.min(bottom, low) - Math.max(top, high) > 40);
    const turn = Math.max(x, ...passed.map(({ right }) => right + 8));
    return ends.map((end) => {
      const bend = (end.x - turn) * 0.55;
      const path = `M${x} ${y}H${turn}C${turn + bend} ${y} ${end.x - bend} ${end.y} ${end.x} ${end.y}`;
      return { id: end.row.id, path, isLate: end.row.late };
    });
  };

  const [pill, first] = [places(`[data-row="${startupId}"]`)[0], circle(startupId)];
  if (!pill || !first) return [];
  const mentors = board.mentors.filter((row) => row.startupId === startupId);
  // What somebody else has to do after a session with this mentor is not theirs.
  const stepsOf = (mentor: BoardRow) =>
    board.steps.filter((step) => step.from === mentor.id && (!step.person || step.personId === mentor.personId));
  const wordsOf = (rows: BoardRow[]) => rows.flatMap((row) => places(`[data-row="${row.id}"] p`));
  const others = places('[aria-pressed="false"] > :last-child, [aria-labelledby="choose-heading"] a');
  const edge = Math.max(...wordsOf(mentors.filter((row) => stepsOf(row).length > 0)).map(({ right }) => right)) + 20;
  return [
    ...fan(pill.right, first.y, mentors, others),
    ...mentors.flatMap((mentor) => {
      const cy = circle(mentor.id)?.y ?? 0;
      return fan(edge, cy, stepsOf(mentor), wordsOf(mentors)).map((line) => ({ ...line, dot: { cx: edge, cy } }));
    }),
  ].sort((a, b) => Number(a.isLate) - Number(b.isLate));
}

/** Its large number is drawn before it. On a wide screen the chosen startup is in sight beside it, so its name is only heard. */
function StepName({ n, name, seen }: { n: number; name: string; seen?: string }) {
  return (
    <>
      <span className={styles.number}>
        {n}
        <span>. </span>
      </span>
      {seen ? (
        <span data-seen={seen} className={styles.short}>
          <span>{name}</span>
        </span>
      ) : (
        <span>{name}</span>
      )}
    </>
  );
}

/** The startups on the left. Beside them, for the chosen one, the people who help it and what to do next. */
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

  // They come once the rows have their places. A message above the steps moves those, and the height of the board can stay as it was.
  useEffect(() => {
    const box = area.current;
    const id = startup?.id;
    if (!box || !id) return;
    const draw = () => setLines(linesOf(box, board, id));
    const watch = new ResizeObserver(draw);
    watch.observe(box);
    void document.fonts.ready.then(draw);
    return () => watch.disconnect();
  }, [board, startup?.id, said]);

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
  const rowOf = (row: BoardRow, kind = "") => (
    <li key={row.id} data-row={row.id} className={`${styles.row} ${kind}`}>
      {row.person ? (
        <Initials name={row.person} />
      ) : (
        <span className={styles.missing}>
          <Icon name="plus" />
        </span>
      )}
      <div className={styles.words}>
        <p>
          {row.href ? (
            <AppLink href={row.href} {...(row.short ? { "aria-label": row.title } : {})}>
              {row.short ?? row.title}
            </AppLink>
          ) : (
            row.title
          )}
        </p>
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

  const nameOf = (row: BoardRow) => (
    <>
      <Initials name={row.title} kind="startup" />
      <span className={styles.name}>
        <strong>{row.title}</strong>
        {row.late ? <Tag tone="attention">{row.detail}</Tag> : <span>{row.detail}</span>}
      </span>
    </>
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
      <Panel id="choose" title={<StepName n={1} name={isOnly ? labels.only : labels.choose} />} about={isOnly ? about.only : about.choose}>
        <ul className={styles.list}>
          {board.startups.map((row) => (
            <li key={row.id}>
              {isOnly ? (
                <Link href={`/startups/${row.id}`} data-row={row.id} className={`${styles.startup} ${styles.on}`}>
                  {nameOf(row)}
                </Link>
              ) : (
                <button
                  type="button"
                  data-row={row.id}
                  className={`${styles.startup} ${row.id === startup.id ? styles.on : ""}`}
                  aria-pressed={row.id === startup.id}
                  onClick={() => choose(row.id)}
                >
                  {nameOf(row)}
                </button>
              )}
            </li>
          ))}
        </ul>
        {isOnly ? null : (
          <div className={styles.buttons}>
            <ButtonLink href={`/startups/${startup.id}`} variant="ghost">
              {fill(labels.open, { startup: startup.title })}
            </ButtonLink>
          </div>
        )}
      </Panel>
      <Panel
        id="mentors"
        title={<StepName n={2} name={fill(labels.mentorsOf, { startup: startup.title })} seen={labels.mentors} />}
        about={about.mentorsOf}
      >
        {mentors.length > 0 ? <ul className={styles.list}>{mentors.map((row) => rowOf(row))}</ul> : <p>{labels.noMentors}</p>}
        <div className={styles.buttons}>{deedsOf(startup).map(([task, deed]) => buttonFor(task, startup, deed, "ghost"))}</div>
      </Panel>
      <Panel
        id="steps"
        title={<StepName n={3} name={fill(labels.nextFor, { startup: startup.title })} seen={labels.next} />}
        about={about.steps}
      >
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
        {steps.length > 0 ? <ul className={styles.list}>{steps.map((row) => rowOf(row, styles.steps))}</ul> : <p>{labels.noSteps}</p>}
      </Panel>
      <svg className={styles.lines} aria-hidden="true">
        {lines.map((line) => (
          <path key={line.id} d={line.path} className={line.isLate ? styles.late : undefined} />
        ))}
        {lines.map((line) =>
          line.dot ? <circle key={line.id} {...line.dot} r="4" className={line.isLate ? styles.late : undefined} /> : null
        )}
      </svg>
    </div>
  );
}
