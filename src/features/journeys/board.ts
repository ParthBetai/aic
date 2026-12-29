import type { SessionUser, UserRole } from "@/features/auth/types";
import type { JourneyData, JourneySession } from "@/features/journeys/repo";
import type { RequestRow } from "@/features/requests/repo";
import { howItIsGoing } from "@/features/today/rules";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { formatIstDay, formatIstSoon, istDay } from "@/lib/format";

export type Task = "schedule" | "find" | "remind" | "notes" | "done" | "missed" | "wrapUp" | "ask" | "read";

/** The tasks each role can pick up, in the order they are shown. */
export const TASKS: Record<UserRole, ReadonlyArray<Task>> = {
  admin: ["schedule", "find", "remind", "notes", "done", "missed"],
  portfolio_manager: ["schedule", "find", "remind", "notes", "done", "missed"],
  mentor: ["wrapUp", "notes", "done"],
  founder: ["ask", "done", "read"],
};

export const taskNames = (dict: Dictionary): Record<Task, string> => ({
  schedule: dict.sessions.schedule,
  find: dict.requests.findTitle,
  remind: dict.today.nudge,
  notes: dict.today.writeNotes,
  done: dict.room.markDone,
  missed: dict.today.didNotMeet,
  wrapUp: dict.room.wrapUp,
  ask: dict.requests.askButton,
  read: dict.journeys.readNotes,
});

export interface Change {
  url: string;
  body: Record<string, unknown>;
}

/** What a task does to a row: it opens a page, or changes something and says so. */
export type Deed = { href: string } | (Change & { said: string; undo?: Change });

export interface BoardRow {
  id: string;
  /** The row this one belongs to, one column to the left. */
  from: string | null;
  startupId: string;
  startupName: string;
  personId: string | null;
  /** Null when somebody still has to be found or chosen. */
  person: string | null;
  title: string;
  detail: string;
  href: string;
  /** done: nothing to do. date: it has a day. todo: somebody has to act. missing: not there yet. more: the rest. */
  mark: "done" | "date" | "todo" | "missing" | "more";
  late: boolean;
  /** Where its calendar button leads, and what that button is called. */
  date: { href: string; label: string } | null;
  deeds: Partial<Record<Task, Deed>>;
}

export interface BoardPerson {
  id: string;
  name: string;
  todo: number;
  late: number;
}

export interface Board {
  startups: BoardRow[];
  mentors: BoardRow[];
  steps: BoardRow[];
  people: BoardPerson[];
}

/** Rows one startup may take in a column. What is left over is one line that leads to the startup. */
const MOST_ROWS = 4;
/** The busiest. shortcut: with more than these waiting, the rest are found through their startup; add a list if that gets slow. */
const MOST_PEOPLE = 8;

const ORDER: Record<BoardRow["mark"], number> = { date: 1, todo: 2, missing: 3, done: 4, more: 5 };
const byNeed = (a: BoardRow, b: BoardRow) => Number(b.late) - Number(a.late) || ORDER[a.mark] - ORDER[b.mark];

export function buildBoard(data: JourneyData, user: Pick<SessionUser, "id" | "role">, dict: Dictionary): Board {
  const text = dict.journeys;
  const locale = dict.brand.dateLocale;
  const today = istDay();
  const isStaff = user.role === "admin" || user.role === "portfolio_manager";
  const isFounder = user.role === "founder";

  const forStartup = (startup: JourneyData["startups"][number]) => {
    const path = `/startups/${startup.id}`;
    const base = { startupId: startup.id, startupName: startup.name, personId: null, person: null, late: false, date: null, deeds: {} };
    const live = data.assignments.filter((one) => one.startupId === startup.id);
    const sessions = data.sessions.filter((one) => one.startupId === startup.id);
    const planFor = (assignmentId: string) => ({ href: `/sessions/new?startup=${startup.id}&with=${assignmentId}` });

    const mentors: BoardRow[] = live.map((one) => ({
      ...base,
      id: one.id,
      from: startup.id,
      personId: one.mentorId,
      person: one.mentorName ?? dict.page.formerMentor,
      title: one.mentorName ?? dict.page.formerMentor,
      detail: dict.values.kind[one.kind],
      href: isStaff ? `/mentors/${one.mentorId}` : path,
      mark: "done",
      date: isStaff ? { ...planFor(one.id), label: fill(text.pair, { task: dict.sessions.schedule, title: one.mentorName ?? "" }) } : null,
      deeds: isStaff ? { schedule: planFor(one.id) } : {},
    }));
    for (const request of data.requests.filter((one) => one.startupId === startup.id)) mentors.push({ ...base, ...forRequest(request) });

    const steps: BoardRow[] = sessions.filter((one) => one.needsWrapUp && !isFounder).map((one) => ({ ...base, ...forLate(one) }));
    for (const { id, mentorName } of live) {
      const theirs = sessions.filter((one) => one.assignmentId === id);
      const next = theirs.find((one) => one.outcome === "to_come");
      if (next) steps.push({ ...base, ...ofSession(next), mark: "date", detail: formatIstSoon(next.startsAt, locale), date: whenOf(next) });
      else if (isStaff) {
        steps.push({
          ...base,
          id: `plan-${id}`,
          from: id,
          title: dict.sessions.schedule,
          detail: fill(text.with, { name: mentorName ?? dict.page.formerMentor }),
          ...planFor(id),
          mark: "missing",
          deeds: { schedule: planFor(id) },
        });
      }
      const last = theirs.filter((one) => one.outcome === "held" && !one.needsWrapUp).at(-1);
      if (last) {
        const deeds = isFounder ? { read: { href: `/sessions/${last.id}` } } : { notes: { href: `/sessions/${last.id}` } };
        steps.push({ ...base, ...ofSession(last), mark: "done", detail: dict.values.outcome.held, date: whenOf(last), deeds });
      }
    }
    for (const one of data.actions.filter((action) => action.startupId === startup.id)) {
      const url = `/api/actions/${one.id}`;
      const mayFinish = !isFounder || one.ownerId === user.id;
      steps.push({
        ...base,
        id: one.id,
        from: live.some((mentor) => mentor.id === one.assignmentId) ? one.assignmentId : null,
        personId: one.ownerId,
        person: one.ownerName ?? dict.page.formerPerson,
        title: one.action,
        detail: fill(text.due, { date: formatIstDay(one.dueOn, locale) }),
        href: `/sessions/${one.sessionId}`,
        mark: "todo",
        late: one.dueOn < today,
        deeds: mayFinish ? { done: { url, body: { done: true }, said: dict.room.done, undo: { url, body: { done: false } } } } : {},
      });
    }

    const cap = (rows: BoardRow[]): BoardRow[] => {
      const sorted = rows.sort(byNeed);
      if (sorted.length <= MOST_ROWS) return sorted;
      const more = sorted.length - MOST_ROWS + 1;
      const rest = {
        id: `more-${sorted[0]?.id}`,
        from: null,
        title: fill(text.others, { n: more }),
        detail: startup.name,
        href: path,
        mark: "more" as const,
      };
      return [...sorted.slice(0, MOST_ROWS - 1), { ...base, ...rest }];
    };
    const going = howItIsGoing(startup, dict);
    const next = sessions.find((one) => one.outcome === "to_come");
    const row: BoardRow = {
      ...base,
      id: startup.id,
      from: null,
      person: startup.name,
      title: startup.name,
      // Only AIC sees every mentor and session, so only AIC can say how a startup is going.
      detail: isStaff ? going.text : dict.values.stage[startup.stage],
      href: path,
      mark: isStaff && going.attention ? "todo" : "done",
      date:
        isStaff && live.length > 0
          ? { href: `/sessions/new?startup=${startup.id}`, label: fill(text.pair, { task: dict.sessions.schedule, title: startup.name }) }
          : next
            ? whenOf(next)
            : null,
      deeds: isStaff
        ? {
            ...(live.length > 0 ? { schedule: { href: `/sessions/new?startup=${startup.id}` } } : {}),
            find: { href: `${path}#find-heading` },
          }
        : isFounder
          ? { ask: { href: "/help" } }
          : {},
    };
    return {
      row,
      everyone: [...mentors, ...steps],
      mentors: cap(mentors),
      steps: cap(steps),
      needs: [...mentors, ...steps].filter((one) => one.late).length,
    };
  };

  const ofSession = (one: JourneySession) => ({
    id: one.id,
    from: data.assignments.some((mentor) => mentor.id === one.assignmentId) ? one.assignmentId : null,
    personId: one.mentorId,
    person: one.mentorName ?? dict.page.formerMentor,
    title: one.title,
    href: `/sessions/${one.id}`,
  });
  const whenOf = (one: JourneySession) => ({
    href: `/sessions/${one.id}`,
    label: fill(text.pair, { task: formatIstSoon(one.startsAt, locale), title: one.title }),
  });

  const forLate = (one: JourneySession) => {
    const url = `/api/sessions/${one.id}/outcome`;
    const unanswered = one.outcome === "needs_update";
    const canRemind = one.late && data.assignments.some((mentor) => mentor.id === one.assignmentId);
    const name = one.mentorName ?? dict.page.formerMentor;
    const deeds: BoardRow["deeds"] = isStaff
      ? {
          ...(canRemind ? { remind: { url: `/api/sessions/${one.id}/nudge`, body: {}, said: fill(dict.today.nudged, { name }) } } : {}),
          notes: { href: `/sessions/${one.id}` },
          ...(unanswered
            ? {
                missed: {
                  url,
                  body: { status: "missed", from: "planned" },
                  said: dict.today.markedMissed,
                  undo: { url, body: { status: "planned", from: "missed" } },
                },
              }
            : {}),
        }
      : { wrapUp: { href: `/sessions/${one.id}/wrap-up` }, notes: { href: `/sessions/${one.id}` } };
    return {
      ...ofSession(one),
      mark: "todo" as const,
      late: one.late,
      detail: unanswered ? dict.values.outcome.needs_update : text.needsNotes,
      deeds,
    };
  };

  const forRequest = (one: RequestRow) => {
    // A founder hears who was asked only once that mentor has said yes.
    const named = isStaff && (one.state === "approve" || one.state === "asked") ? one.mentorName : null;
    const state = one.state as keyof typeof text.request;
    return {
      id: one.id,
      from: one.startupId,
      personId: named ? one.mentorId : null,
      person: named,
      title: one.need,
      detail: isStaff ? text.request[state] : text.looking,
      href: isStaff ? `/requests/${one.id}` : "/help#requests-heading",
      mark: named ? ("todo" as const) : ("missing" as const),
      late: isStaff && (state === "unanswered" || state === "refused"),
      deeds: isStaff ? { find: { href: `/requests/${one.id}` } } : {},
    };
  };

  const parts = data.startups
    .map(forStartup)
    .sort((a, b) => b.needs - a.needs || Number(b.row.mark === "todo") - Number(a.row.mark === "todo"));

  const people = new Map<string, BoardPerson>();
  for (const { personId, person, mark, late } of parts.flatMap((part) => part.everyone)) {
    if (!personId || !person) continue;
    const known = people.get(personId) ?? { id: personId, name: person, todo: 0, late: 0 };
    people.set(personId, { ...known, todo: known.todo + Number(mark === "todo"), late: known.late + Number(mark === "todo" && late) });
  }

  return {
    startups: parts.map((part) => part.row),
    mentors: parts.flatMap((part) => part.mentors),
    steps: parts.flatMap((part) => part.steps),
    people: [...people.values()].sort((a, b) => b.late - a.late || b.todo - a.todo || a.name.localeCompare(b.name)).slice(0, MOST_PEOPLE),
  };
}
