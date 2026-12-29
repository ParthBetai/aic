"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import styles from "@/components/app/journeys.module.css";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Initials } from "@/components/ui/Initials";
import { RoundButton, RoundLink } from "@/components/ui/Round";
import ui from "@/components/ui/ui.module.css";
import type { Board, BoardRow, Change, Deed, Task } from "@/features/journeys/board";
import { bend, GAP_WIDTH, middleOf, notchOutline, ROW_HEIGHT } from "@/features/journeys/lines";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { postJson } from "@/lib/post-json";

const STARTUPS_SHOWN = 2;
/** Rows one startup takes in a column before the rest fold into one. */
const ROWS_SHOWN = 4;
const FEWEST_ROWS = 5;
const PERSON_WIDTH = 57;
/** Where the lines of the first, second and third row turn, so that they do not lie on each other. */
const TURNS = [14, 20, 26];

export interface JourneyBoardProps {
  board: Board;
  tasks: ReadonlyArray<Task>;
  names: Record<Task, string>;
  labels: Dictionary["journeys"];
  headings: { startups: string; mentors: string };
  undoLabel: string;
  failedText: string;
  tools: ReactNode;
}

/** Stands for the rows of one startup that do not fit, until someone asks for them. */
interface Fold {
  id: string;
  startup: BoardRow;
  count: number;
  /** The first of them, which gets the focus once they are out. */
  next: string;
}

function Lines({ from, to, height }: { from: ReadonlyArray<BoardRow | Fold>; to: ReadonlyArray<BoardRow | Fold>; height: number }) {
  const port = (x: number, y: number, tone = "") => (
    <g className={tone}>
      <circle cx={x} cy={y} r={9} className={styles.halo} />
      <circle cx={x} cy={y} r={3} className={styles.port} />
    </g>
  );
  return (
    <svg className={styles.lines} viewBox={`0 0 ${GAP_WIDTH} ${height}`} aria-hidden="true">
      {to.map((row, index) => {
        if (!("from" in row)) return null;
        const parent = from.findIndex((one) => one.id === row.from);
        if (parent < 0) return null;
        const [start, end] = [middleOf(parent, from.length, height), middleOf(index, to.length, height)];
        return (
          <g
            key={row.id}
            className={[row.late ? styles.lineLate : "", row.mark === "missing" ? styles.lineMissing : ""].filter(Boolean).join(" ")}
          >
            <path d={bend(start, end, TURNS[parent % TURNS.length] ?? GAP_WIDTH / 2)} />
            {port(0, start)}
            {port(GAP_WIDTH, end)}
          </g>
        );
      })}
    </svg>
  );
}

export function JourneyBoard({ board, tasks, names, labels, headings, undoLabel, failedText, tools }: JourneyBoardProps) {
  const router = useRouter();
  const hintId = useId();
  const area = useRef<HTMLDivElement>(null);
  const told = useRef<HTMLParagraphElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [unfolded, setUnfolded] = useState<ReadonlyArray<string>>([]);
  const [first, setFirst] = useState(0);
  const [task, setTask] = useState<Task | null>(null);
  const [wire, setWire] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; undo?: Change } | null>(null);

  // The row that was acted on may be gone, so focus moves to what was said about it.
  useEffect(() => {
    if (said) told.current?.focus();
  }, [said]);

  // Someone whose last task was just finished is no longer among the people, and then everyone is shown again.
  const who = board.people.some((person) => person.id === picked) ? picked : null;
  // On a phone the tasks are below the rows, so the first row that fits comes into view.
  useEffect(() => {
    if (task) area.current?.querySelector(`.${styles.target}`)?.scrollIntoView({ block: "nearest" });
  }, [task]);

  const everyRow = [...board.mentors, ...board.steps];
  const wanted = who
    ? board.startups.filter((row) => everyRow.some((one) => one.startupId === row.id && one.personId === who))
    : board.startups;
  const start = first < wanted.length ? first : 0;
  const startups = wanted.slice(start, start + STARTUPS_SHOWN);
  const foldOf = (rows: ReadonlyArray<BoardRow>) =>
    startups.flatMap((startup): (BoardRow | Fold)[] => {
      const own = rows.filter((row) => row.startupId === startup.id);
      if (own.length <= ROWS_SHOWN || unfolded.includes(startup.id)) return own;
      return [
        ...own.slice(0, ROWS_SHOWN - 1),
        { id: `fold-${startup.id}`, startup, count: own.length - ROWS_SHOWN + 1, next: own[ROWS_SHOWN - 1]?.id ?? "" },
      ];
    });
  const columns = [startups, foldOf(board.mentors), foldOf(board.steps)] as const;
  const height = Math.max(FEWEST_ROWS, ...columns.map((rows) => rows.length)) * ROW_HEIGHT;
  const fits = task ? columns.flat().filter((row) => "deeds" in row && row.deeds[task]).length : 0;

  const pick = (next: Task | null) => {
    setTask(next);
    setWire(null);
    setSaid(null);
  };
  const send = async ({ url, body }: Change, then: { text: string; undo?: Change } | null) => {
    setBusy(true);
    const answer = await postJson(url, body, failedText);
    setBusy(false);
    // A saved change can still come with bad news, such as an email that did not go out. A failed undo may be tried again.
    if (answer.error) setSaid({ text: answer.error, ...(then ? {} : { undo: { url, body } }) });
    else setSaid(then && { ...then, text: answer.notice ?? then.text });
    // After a refusal too: someone else may have been quicker.
    router.refresh();
  };
  const run = (deed: Deed) => {
    pick(null);
    if ("href" in deed) router.push(deed.href);
    else void send(deed, { text: deed.said, ...(deed.undo ? { undo: deed.undo } : {}) });
  };
  /** Draws the line from a row to the task that is being given to it. */
  const reach = (row: HTMLElement) => {
    const chip = area.current?.querySelector("[aria-pressed=true]");
    if (!area.current || !chip) return;
    const [box, a, b] = [area.current, row, chip].map((one) => one.getBoundingClientRect()) as [DOMRect, DOMRect, DOMRect];
    const [x1, y1, x2, y2] = [a.right - box.left, a.top + a.height / 2 - box.top, b.left - box.left, b.top + b.height / 2 - box.top];
    const pull = Math.max(24, (x2 - x1) / 2);
    setWire(`M${x1} ${y1}C${x1 + pull} ${y1} ${x2 - pull} ${y2} ${x2} ${y2}`);
  };

  const buttonsOf = (row: BoardRow) => {
    const deed = task ? row.deeds[task] : undefined;
    if (task && deed) {
      const label = fill(labels.pair, { task: names[task], title: row.title });
      return "href" in deed ? (
        <RoundLink icon="forward" line href={deed.href} label={label} />
      ) : (
        <RoundButton icon="forward" line label={label} disabled={busy} onClick={() => run(deed)} />
      );
    }
    const options = tasks.filter((one) => row.deeds[one]);
    const menu = `menu-${row.id}`;
    return (
      <>
        {row.mark === "done" ? (
          <span className={styles.tick}>
            <Icon name="done" />
          </span>
        ) : null}
        {row.date ? <RoundLink icon="calendar" line {...row.date} /> : null}
        {row.mark === "todo" && options.length > 0 ? (
          <>
            <button
              type="button"
              className={styles.more}
              aria-label={fill(labels.options, { title: row.title })}
              popoverTarget={menu}
              style={{ anchorName: `--${menu}` } as CSSProperties}
            >
              <Icon name="more" />
            </button>
            <ul id={menu} popover="auto" className={styles.menu} style={{ positionAnchor: `--${menu}` } as CSSProperties}>
              {options.map((one) => {
                const choice = row.deeds[one];
                return choice ? (
                  <li key={one}>
                    {"href" in choice ? (
                      <Link href={choice.href}>{names[one]}</Link>
                    ) : (
                      <button type="button" disabled={busy} popoverTarget={menu} popoverTargetAction="hide" onClick={() => run(choice)}>
                        {names[one]}
                      </button>
                    )}
                  </li>
                ) : null;
              })}
            </ul>
          </>
        ) : null}
      </>
    );
  };

  const rowOf = (row: BoardRow, isStartup: boolean) => {
    const deed = task ? row.deeds[task] : undefined;
    const reachable = deed
      ? {
          onPointerEnter: (event: React.PointerEvent<HTMLElement>) => reach(event.currentTarget),
          onPointerLeave: () => setWire(null),
          onFocus: (event: React.FocusEvent<HTMLElement>) => reach(event.currentTarget),
          onBlur: () => setWire(null),
          onDragOver: (event: React.DragEvent<HTMLElement>) => {
            event.preventDefault();
            reach(event.currentTarget);
          },
          onDragLeave: () => setWire(null),
          onDrop: (event: React.DragEvent<HTMLElement>) => {
            event.preventDefault();
            run(deed);
          },
        }
      : {};
    const look = [styles.row, isStartup ? styles.big : "", deed ? styles.target : "", row.mark === "todo" ? styles.todo : ""];
    return (
      <li key={row.id} className={look.filter(Boolean).join(" ")} {...reachable}>
        {row.person ? (
          <Initials name={row.person} />
        ) : (
          <span className={styles.missing}>
            <Icon name="plus" />
          </span>
        )}
        <p className={styles.words}>
          <Link id={`row-${row.id}`} href={row.href}>
            {row.title}
          </Link>
          <span>{row.detail}</span>
          {isStartup ? null : <span className={styles.of}>{row.startupName}</span>}
        </p>
        <div className={styles.buttons}>{buttonsOf(row)}</div>
      </li>
    );
  };

  const unfold = ({ startup, next }: Fold) => {
    flushSync(() => setUnfolded([...unfolded, startup.id]));
    document.getElementById(`row-${next}`)?.focus();
  };
  const foldRow = (fold: Fold) => (
    <li key={fold.id} className={styles.row}>
      <span className={styles.missing}>
        <Icon name="more" />
      </span>
      <p className={styles.words}>
        <button type="button" onClick={() => unfold(fold)}>
          {fill(labels.others, { n: fold.count })}
        </button>
        <span>{fold.startup.title}</span>
      </p>
    </li>
  );

  const column = (id: string, heading: ReactNode, rows: ReadonlyArray<BoardRow | Fold>, before?: ReadonlyArray<BoardRow | Fold>) => (
    <section className={`${styles.column} ${id === "steps" ? styles.tight : ""}`} aria-labelledby={`${id}-heading`}>
      <div className={styles.heading}>{heading}</div>
      <div className={styles.sheet} style={{ "--height": `${height / 16}rem` } as CSSProperties}>
        {before ? <Lines from={before} to={rows} height={height} /> : null}
        <ul>{rows.map((row) => ("count" in row ? foldRow(row) : rowOf(row, !before)))}</ul>
      </div>
    </section>
  );

  const notch = { "--notch": notchOutline(board.people.length * PERSON_WIDTH + 24) } as CSSProperties;
  return (
    <section className={styles.board} style={board.people.length > 0 ? notch : undefined} aria-labelledby="board-heading">
      <div className={styles.head}>
        <div>
          <h2 id="board-heading">{labels.board}</h2>
          <div className={styles.told}>
            <p ref={told} tabIndex={-1} role="status">
              {said?.text ?? (task ? (fits > 0 ? fill(labels.pick, { n: fits }) : labels.pickNone) : "")}
            </p>
            {said?.undo ? (
              <Button variant="ghost" disabled={busy} onClick={() => said.undo && void send(said.undo, null)}>
                {undoLabel}
              </Button>
            ) : null}
          </div>
        </div>
        {board.people.length > 0 ? (
          <div role="group" aria-label={labels.people} className={styles.people}>
            {board.people.map((person) => (
              <button
                key={person.id}
                type="button"
                className={styles.person}
                aria-pressed={who === person.id}
                onClick={() => {
                  setPicked(who === person.id ? null : person.id);
                  setFirst(0);
                }}
              >
                <Initials name={person.name} />
                <span aria-hidden="true" className={person.late > 0 ? styles.countLate : person.todo > 0 ? styles.countTodo : styles.count}>
                  {person.todo}
                </span>
                <span className="visually-hidden">
                  {fill(person.late > 0 ? labels.personLate : labels.person, { name: person.name, n: person.todo, late: person.late })}
                </span>
              </button>
            ))}
          </div>
        ) : null}
        <div className={`${ui.panelTools} screen-only`}>{tools}</div>
      </div>

      <div ref={area} className={styles.columns}>
        {column(
          "startups",
          <>
            {wanted.length > STARTUPS_SHOWN ? (
              <RoundButton
                icon="back"
                line
                label={labels.earlier}
                aria-disabled={start === 0}
                onClick={() => setFirst(Math.max(0, start - STARTUPS_SHOWN))}
              />
            ) : null}
            <h3 id="startups-heading">
              {headings.startups}
              {wanted.length > STARTUPS_SHOWN ? (
                <span>{fill(labels.range, { from: start + 1, to: start + startups.length, total: wanted.length })}</span>
              ) : null}
            </h3>
            {wanted.length > STARTUPS_SHOWN ? (
              <RoundButton
                icon="forward"
                line
                label={labels.later}
                aria-disabled={start + STARTUPS_SHOWN >= wanted.length}
                onClick={() => start + STARTUPS_SHOWN < wanted.length && setFirst(start + STARTUPS_SHOWN)}
              />
            ) : null}
          </>,
          columns[0]
        )}
        {column("mentors", <h3 id="mentors-heading">{headings.mentors}</h3>, columns[1], columns[0])}
        {column("steps", <h3 id="steps-heading">{labels.steps}</h3>, columns[2], columns[1])}
        <section className={styles.column} aria-labelledby="tasks-heading">
          <div className={styles.heading}>
            <h3 id="tasks-heading">{labels.tasks}</h3>
          </div>
          <p id={hintId} className="visually-hidden">
            {labels.tasksHint}
          </p>
          <ul className={styles.chips}>
            {tasks.map((one) => (
              <li key={one}>
                <button
                  type="button"
                  draggable
                  className={styles.chip}
                  aria-pressed={task === one}
                  aria-describedby={hintId}
                  onClick={() => pick(task === one ? null : one)}
                  onKeyDown={(event) => event.key === "Escape" && pick(null)}
                  onDragStart={(event) => {
                    event.dataTransfer.setData("text/plain", names[one]);
                    event.dataTransfer.effectAllowed = "link";
                    pick(one);
                  }}
                  onDragEnd={() => pick(null)}
                >
                  {names[one]}
                </button>
              </li>
            ))}
          </ul>
        </section>
        {wire ? (
          <svg className={styles.wire} aria-hidden="true">
            <path d={wire} />
          </svg>
        ) : null}
      </div>
    </section>
  );
}
