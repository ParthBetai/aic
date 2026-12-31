import { AppShell } from "@/components/app/AppShell";
import { JourneyBoard } from "@/components/app/JourneyBoard";
import { Rings } from "@/components/app/Rings";
import { SessionTable } from "@/components/app/SessionTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { Initials } from "@/components/ui/Initials";
import { Panel } from "@/components/ui/Panel";
import { requirePage } from "@/features/auth/guard";
import { buildBoard, taskNames, TASKS } from "@/features/journeys/board";
import { loadJourneys } from "@/features/journeys/repo";
import { listSessions } from "@/features/sessions/repo";
import { count, fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatMonth, istDay } from "@/lib/format";

export default async function JourneysPage() {
  const page = await requirePage();
  const { dict, user } = page;
  const text = dict.journeys;
  const month = istDay().slice(0, 7);
  const monthName = formatMonth(month, dict.brand.dateLocale);
  const { data, sessions } = await withUserDb(user.id, async (client) => ({
    data: await loadJourneys(client, month),
    sessions: await listSessions(client, "f.month = $1 AND f.outcome <> 'cancelled'", [month], "DESC"),
  }));
  const total = data.counts?.planned ?? 0;
  const ring = (key: "held" | "to_come") => {
    const value = data.counts?.[key] ?? 0;
    const name = dict.values.outcome[key];
    return {
      key,
      name,
      value,
      share: fill(text.share, { n: value, total }),
      href: `/reports/list?month=${month}&count=${key}`,
    };
  };
  const board = buildBoard(data, user, dict);
  const late = board.startups.filter((row) => row.late).length;

  return (
    <AppShell
      page={page}
      title={text.title}
      lead={
        <>
          <span>{total > 0 ? fill(text.lead, { n: data.counts?.held ?? 0, total, month: monthName }) : text.monthEmpty}</span>{" "}
          {late > 0 ? <span>{count(late, text.leadLate)}</span> : null}
        </>
      }
    >
      {data.startups.length > 0 ? (
        <JourneyBoard
          board={board}
          tasks={TASKS[user.role]}
          names={taskNames(dict)}
          labels={text}
          about={dict.panels}
          undoLabel={dict.common.undo}
          failedText={dict.errors.noAnswer}
        />
      ) : (
        <EmptyState title={dict.startups.emptyTitle} body={text.empty} />
      )}
      <div className="pair">
        <Panel id="going" title={fill(text.going, { month: monthName })} about={dict.panels.going}>
          <Rings rings={[ring("held"), ring("to_come")]} total={total} />
        </Panel>
        {board.people.length > 0 ? (
          <Panel id="people" title={dict.panels.peopleWaitingTitle} about={dict.panels.peopleWaiting}>
            <ul className="plain-list">
              {board.people.map((person) => (
                <li key={person.id} className="person">
                  <Initials name={person.name} />
                  <div>
                    <p>{person.name}</p>
                    <p className="muted-text">{fill(text.personLate, { n: person.todo, late: person.late })}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
      </div>
      <Panel id="month" title={fill(text.month, { month: monthName })} about={dict.panels.month}>
        {sessions.length > 0 ? (
          <SessionTable
            id="month-sessions"
            caption={fill(text.month, { month: monthName })}
            captionHidden
            rows={sessions}
            role={user.role}
            dict={dict}
          />
        ) : (
          <p>{text.monthEmpty}</p>
        )}
      </Panel>
    </AppShell>
  );
}
