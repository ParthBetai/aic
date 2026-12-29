import { AppShell } from "@/components/app/AppShell";
import { JourneyBoard } from "@/components/app/JourneyBoard";
import { Rings } from "@/components/app/Rings";
import { OutcomeTag } from "@/components/app/SessionTable";
import { AppLink } from "@/components/ui/AppLink";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { Initials } from "@/components/ui/Initials";
import { Panel } from "@/components/ui/Panel";
import { requirePage } from "@/features/auth/guard";
import { buildBoard, taskNames, TASKS } from "@/features/journeys/board";
import { loadJourneys, type JourneySession } from "@/features/journeys/repo";
import { fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatIstSoon, formatMonth, istDay } from "@/lib/format";

export default async function JourneysPage() {
  const page = await requirePage();
  const { dict, user } = page;
  const text = dict.journeys;
  const month = istDay().slice(0, 7);
  const monthName = formatMonth(month, dict.brand.dateLocale);
  const data = await withUserDb(user.id, (client) => loadJourneys(client, month));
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
  const sessions = data.sessions.filter((session) => session.month === month).reverse();
  const columns: ReadonlyArray<TableColumn<JourneySession>> = [
    {
      key: "session",
      header: dict.sessions.session,
      isRowHeader: true,
      render: (row) => <AppLink href={`/sessions/${row.id}`}>{row.title}</AppLink>,
    },
    { key: "status", state: true, header: dict.common.status, render: (row) => <OutcomeTag outcome={row.outcome} dict={dict} /> },
    { key: "starts", header: text.starts, nowrap: true, render: (row) => formatIstSoon(row.startsAt, dict.brand.dateLocale) },
    { key: "mentor", header: dict.sessions.mentor, render: (row) => row.mentorName ?? dict.page.formerMentor },
  ];

  return (
    <AppShell page={page} title={text.title}>
      <div className="title-row">
        <h1>{text.title}</h1>
      </div>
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
                    <p>{fill(text.personLate, { n: person.todo, late: person.late })}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
      </div>
      <Panel id="month" title={fill(text.month, { month: monthName })} about={dict.panels.month}>
        {sessions.length > 0 ? (
          <DataTable
            id="month-sessions"
            caption={fill(text.month, { month: monthName })}
            captionHidden
            columns={columns}
            rows={sessions}
            getRowKey={(row) => row.id}
          />
        ) : (
          <p>{text.monthEmpty}</p>
        )}
      </Panel>
    </AppShell>
  );
}
