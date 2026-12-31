import type { SessionUser, UserRole } from "@/features/auth/types";
import type { JourneyData, JourneySession } from "@/features/journeys/repo";
import type { RequestRow } from "@/features/requests/repo";
import { howItIsGoing } from "@/features/today/rules";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { formatIstDay, formatIstSoon, istDay } from "@/lib/format";

export type Task = "schedule" | "find" | "remind" | "notes" | "done" | "missed" | "wrapUp" | "ask";

/** The tasks each role can do, in the order of the buttons. */
export const TASKS: Record<UserRole, ReadonlyArray<Task>> = {
  admin: ["schedule", "find", "remind", "missed", "notes", "done", "ask"],
  portfolio_manager: ["schedule", "find", "remind", "missed", "notes", "done", "ask"],
  mentor: ["wrapUp", "done"],
  founder: ["ask", "done"],
};

export const taskNames = (dict: Dictionary): Record<Task, string> => ({
  schedule: dict.sessions.schedule,
  find: dict.requests.findTitle,
  remind: dict.today.nudge,
  notes: dict.today.writeNotes,
  done: dict.room.markDone,
  missed: dict.today.didNotMeet,
  wrapUp: dict.today.writeNotes,
  ask: dict.requests.askButton,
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
  personId: string | null;
  /** Null when somebody still has to be found or chosen. */
  person: string | null;
  title: string;
  /** The title for someone who reads the detail right under it. */
  short?: string;
  /** Whose it is, and how far it is. */
  detail: string;
  /** Null where this person has no page to open. */
  href: string | null;
  /** done: nothing to do. date: it has a day. todo: somebody has to act. missing: not there yet. */
  mark: "done" | "date" | "todo" | "missing";
  late: boolean;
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

const ORDER: Record<BoardRow["mark"], number> = { date: 1, todo: 2, missing: 3, done: 4 };
const byNeed = (a: BoardRow, b: BoardRow) => Number(b.late) - Number(a.late) || ORDER[a.mark] - ORDER[b.mark];

export function buildBoard(data: JourneyData, user: Pick<SessionUser, "id" | "role">, dict: Dictionary): Board {
  const text = dict.journeys;
  const locale = dict.brand.dateLocale;
  const today = istDay();
  const isStaff = user.role === "admin" || user.role === "portfolio_manager";
  const isFounder = user.role === "founder";

  const forStartup = (startup: JourneyData["startups"][number]) => {
    const path = `/startups/${startup.id}`;
    const base = { startupId: startup.id, personId: null, person: null, late: false, deeds: {} };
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
      href: isStaff ? `/mentors/${one.mentorId}` : null,
      mark: "done",
    }));
    for (const request of data.requests.filter((one) => one.startupId === startup.id)) mentors.push({ ...base, ...forRequest(request) });

    const steps: BoardRow[] = sessions.filter((one) => one.needsWrapUp && !isFounder).map((one) => ({ ...base, ...forLate(one) }));
    for (const { id, mentorName } of live) {
      const theirs = sessions.filter((one) => one.assignmentId === id);
      const next = theirs.find((one) => one.outcome === "to_come");
      if (next)
        steps.push({
          ...base,
          ...ofSession(next),
          mark: "date",
          detail: withMentor(next, text.withOn, formatIstSoon(next.startsAt, locale)),
        });
      else if (isStaff) {
        steps.push({
          ...base,
          id: `plan-${id}`,
          from: id,
          title: fill(text.noPlanWith, { name: mentorName ?? dict.page.formerMentor }),
          short: text.noPlan,
          detail: fill(text.with, { name: mentorName ?? dict.page.formerMentor }),
          ...planFor(id),
          mark: "missing",
          deeds: { schedule: planFor(id) },
        });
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
        detail: fill(text.due, {
          name: one.ownerId === user.id ? dict.panels.youTitle : (one.ownerName ?? dict.page.formerPerson),
          date: formatIstDay(one.dueOn, locale),
        }),
        href: `/sessions/${one.sessionId}`,
        mark: "todo",
        late: one.dueOn < today,
        deeds: mayFinish ? { done: { url, body: { done: true }, said: dict.room.done, undo: { url, body: { done: false } } } } : {},
      });
    }

    const going = howItIsGoing(startup, dict);
    const needs = [...mentors, ...steps].filter((one) => one.late).length;
    const row: BoardRow = {
      ...base,
      id: startup.id,
      from: null,
      person: startup.name,
      title: startup.name,
      // Only AIC sees every mentor and session, so only AIC can say how a startup is going.
      detail: needs > 0 ? fill(text.lateCount, { n: needs }) : isStaff ? going.text : dict.values.stage[startup.stage],
      href: path,
      mark: isStaff && going.attention ? "todo" : "done",
      late: needs > 0,
      deeds: isStaff ? { ask: { href: `${path}?ask=1#find-heading` } } : isFounder ? { ask: { href: "/help" } } : {},
    };
    return {
      row,
      mentors: mentors.sort(byNeed),
      steps: steps.sort(byNeed),
      needs,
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
  /** Mentors need not be told that a session of theirs is with themselves. */
  const withMentor = (one: JourneySession, words: string, what: string) =>
    one.mentorId === user.id ? what : fill(words, { name: one.mentorName ?? dict.page.formerMentor, when: what, state: what });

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
      : { wrapUp: { href: `/sessions/${one.id}/wrap-up` } };
    return {
      ...ofSession(one),
      mark: "todo" as const,
      late: one.late,
      detail: withMentor(one, text.withState, unanswered ? dict.values.outcome.needs_update : text.needsNotes),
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
      // Until an admin says yes, nothing waits on the mentor.
      personId: named && one.state === "asked" ? one.mentorId : null,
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
  for (const { personId, person, mark, late } of parts.flatMap((part) => [...part.mentors, ...part.steps])) {
    if (!personId || !person) continue;
    const known = people.get(personId) ?? { id: personId, name: person, todo: 0, late: 0 };
    people.set(personId, { ...known, todo: known.todo + Number(mark === "todo"), late: known.late + Number(mark === "todo" && late) });
  }

  return {
    startups: parts.map((part) => part.row),
    mentors: parts.flatMap((part) => part.mentors),
    steps: parts.flatMap((part) => part.steps),
    people: [...people.values()]
      .filter((person) => person.late > 0)
      .sort((a, b) => b.late - a.late || b.todo - a.todo || a.name.localeCompare(b.name)),
  };
}
