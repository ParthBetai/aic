import type { TodayAction } from "@/components/app/TodayActions";
import type { LateSession, StartupSummary, SuggestedTime } from "@/features/today/repo";
import { bySeriousThenOldest, days, daysSince, isQuiet } from "@/features/today/rules";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { formatIstDateTime, istClock, istDay } from "@/lib/format";

/** After a nudge the mentor gets two days before the item asks for a decision again. */
const NUDGE_REST_DAYS = 2;

export interface TodayItem {
  id: string;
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
    body: { status: "missed" },
    done: text.markedMissed,
    undo: { url: outcome, body: { status: "planned" } },
  };
  return {
    id: `late-${session.id}`,
    title: fill(session.answered ? text.notesMissing : text.unanswered, { title: session.title }),
    detail: `${session.startupName}, ${mentor}`,
    since: session.endsAt,
    serious: true,
    actions: session.answered ? nudge : [...nudge, missed],
    links: session.answered ? [{ href: `/sessions/${session.id}`, label: text.writeNotes }] : [],
  };
}

function fromSuggestion(session: SuggestedTime, dict: Dictionary): TodayItem {
  const text = dict.sessions;
  return {
    id: `time-${session.id}`,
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

/** Everything that waits for this person, and what waits for someone else after a nudge. */
export function buildToday(
  data: { late: LateSession[]; suggested: SuggestedTime[]; startups: StartupSummary[] },
  dict: Dictionary
): { decisions: TodayItem[]; resting: LateSession[] } {
  const isResting = (s: LateSession) => s.nudgedAt !== null && daysSince(s.nudgedAt) < NUDGE_REST_DAYS;
  const decisions = [
    ...data.late.filter((s) => !isResting(s)).map((s) => fromLate(s, dict)),
    ...data.suggested.map((s) => fromSuggestion(s, dict)),
    // Once something is planned there is nothing left to decide. The table still says how long it has been.
    ...data.startups.filter((s) => s.hasMentor && s.nextAt === null && isQuiet(s)).map((s) => fromQuiet(s, dict)),
  ].sort(bySeriousThenOldest);
  return { decisions, resting: data.late.filter(isResting) };
}
