import type { TodayAction } from "@/components/app/TodayActions";
import type { DataRequestRow } from "@/features/privacy/repo";
import type { RequestRow } from "@/features/requests/repo";
import type { LateSession, StartupSummary, SuggestedTime } from "@/features/today/repo";
import { bySeriousThenOldest, days, daysSince, isQuiet } from "@/features/today/rules";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { formatIstDate, formatIstDateTime, istClock, istDay } from "@/lib/format";

/** After a nudge the mentor gets two days before the item asks for a decision again. */
const NUDGE_REST_DAYS = 2;

export interface TodayItem {
  id: string;
  /** Whose it is, for the circle beside it. */
  who: { name: string; kind: "person" | "startup" };
  title: string;
  detail: string;
  since: Date;
  serious: boolean;
  /** At most two, buttons and links together. The first is the main one. */
  actions: ReadonlyArray<TodayAction>;
  links?: ReadonlyArray<{ href: string; label: string }>;
}

function fromLate(session: LateSession, dict: Dictionary): TodayItem {
  const text = dict.today;
  const outcome = `/api/sessions/${session.id}/outcome`;
  const mentor = session.mentorName ?? dict.page.formerMentor;
  const nudge: TodayAction[] = session.mentorId
    ? [{ label: text.nudge, url: `/api/sessions/${session.id}/nudge`, body: {}, done: fill(text.nudged, { name: mentor }) }]
    : [];
  const missed: TodayAction = {
    label: text.didNotMeet,
    url: outcome,
    body: { status: "missed", from: "planned" },
    done: text.markedMissed,
    undo: { url: outcome, body: { status: "planned", from: "missed" } },
  };
  return {
    id: `late-${session.id}`,
    who: { name: mentor, kind: "person" },
    title: fill(session.answered ? text.notesMissing : text.unanswered, { title: session.title }),
    detail: `${session.startupName}, ${mentor}`,
    since: session.endsAt,
    serious: true,
    actions: session.answered ? nudge : [...nudge, missed],
    // With nobody left to remind, staff must also be able to say that it was held.
    links: session.answered || !session.mentorId ? [{ href: `/sessions/${session.id}`, label: text.writeNotes }] : [],
  };
}

function fromSuggestion(session: SuggestedTime, dict: Dictionary): TodayItem {
  const text = dict.sessions;
  return {
    id: `time-${session.id}`,
    who: { name: session.mentorName ?? dict.page.formerMentor, kind: "person" },
    title: fill(dict.today.newTime, {
      name: session.mentorName ?? dict.page.formerMentor,
      when: formatIstDateTime(session.suggestedAt, dict.brand.dateLocale),
      title: session.title,
    }),
    detail: session.startupName,
    since: session.since,
    serious: false,
    actions: [
      {
        label: text.suggestionConfirm,
        confirmLabel: text.moveAnyway,
        url: `/api/sessions/${session.id}/move`,
        body: { date: istDay(session.suggestedAt), time: istClock(session.suggestedAt), reason: text.suggestionReason },
        done: dict.today.timeConfirmed,
      },
    ],
    links: [{ href: `/sessions/${session.id}`, label: dict.today.otherTime }],
  };
}

function fromQuiet(startup: StartupSummary, dict: Dictionary): TodayItem {
  const text = dict.today;
  const since = startup.lastHeldAt ?? startup.createdAt;
  return {
    id: `quiet-${startup.id}`,
    who: { name: startup.name, kind: "startup" },
    title: startup.lastHeldAt
      ? fill(text.quietTitle, { name: startup.name, days: days(daysSince(since), dict) })
      : fill(text.neverMetTitle, { name: startup.name }),
    detail: text.quietDetail,
    since,
    serious: true,
    actions: [],
    links: [{ href: `/sessions/new?startup=${startup.id}`, label: dict.sessions.schedule }],
  };
}

/** What a request needs from this person now, or nothing. */
function fromRequest(request: RequestRow, isAdmin: boolean, dict: Dictionary): TodayItem | null {
  const text = dict.requests;
  const names = { startup: request.startupName, name: request.mentorName ?? dict.page.formerMentor };
  const item = {
    id: `request-${request.id}`,
    who: { name: request.startupName, kind: "startup" as const },
    detail: `“${request.need.trim().replace(/[.।]$/, "")}”`,
    since: request.since,
    serious: true,
  };
  const link = (label: string) => [{ href: `/requests/${request.id}`, label }];
  if (request.state === "approve") {
    if (!isAdmin || !request.mentorId) return null;
    return {
      ...item,
      title: fill(text.todayApprove, names),
      actions: [
        {
          label: fill(text.approveAndAsk, { name: names.name.split(" ")[0] ?? names.name }),
          url: `/api/requests/${request.id}/mentor`,
          body: { mentorId: request.mentorId },
          done: fill(text.asked, names),
        },
      ],
      links: link(text.seeOthers),
    };
  }
  // The portfolio manager chooses. An admin steps in only when a startup has none.
  if (isAdmin && request.hasManager) return null;
  const title = {
    choose: text.todayChoose,
    unanswered: text.todayUnanswered,
    refused: text.todayRefused,
  }[request.state as string];
  return title ? { ...item, title: fill(title, names), actions: [], links: link(text.choose) } : null;
}

function fromDataRequest(request: DataRequestRow, dict: Dictionary): TodayItem {
  const text = dict.today;
  return {
    id: `data-${request.id}`,
    who: { name: request.personName, kind: "person" },
    title: fill(text.dataRequest, { name: request.personName, type: dict.privacy.types[request.type] }),
    detail: fill(text.dataRequestDue, { date: formatIstDate(request.dueOn, dict.brand.dateLocale) }),
    since: request.createdAt,
    serious: true,
    actions: [],
    links: [{ href: `/data-requests/${request.id}`, label: text.dataRequestOpen }],
  };
}

/** Everything that waits for this person, and what waits for someone else after a nudge. */
export function buildToday(
  data: { late: LateSession[]; suggested: SuggestedTime[]; startups: StartupSummary[]; requests: RequestRow[]; dataRequests: DataRequestRow[] },
  isAdmin: boolean,
  dict: Dictionary
): { decisions: TodayItem[]; resting: LateSession[] } {
  const isResting = (s: LateSession) => s.nudgedAt !== null && daysSince(s.nudgedAt) < NUDGE_REST_DAYS;
  const decisions = [
    ...data.late.filter((s) => !isResting(s)).map((s) => fromLate(s, dict)),
    ...data.suggested.map((s) => fromSuggestion(s, dict)),
    // Once something is planned there is nothing left to decide. The table still says how long it has been.
    ...data.startups.filter((s) => s.hasMentor && s.nextAt === null && isQuiet(s)).map((s) => fromQuiet(s, dict)),
    ...data.requests.map((r) => fromRequest(r, isAdmin, dict)).filter((item) => item !== null),
    ...(isAdmin ? data.dataRequests.filter((r) => !r.closedAt).map((r) => fromDataRequest(r, dict)) : []),
  ].sort(bySeriousThenOldest);
  return { decisions, resting: data.late.filter(isResting) };
}
