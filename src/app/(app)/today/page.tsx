import { AppShell } from "@/components/app/AppShell";
import { TodayActions } from "@/components/app/TodayActions";
import { AppLink } from "@/components/ui/AppLink";
import { DataTable } from "@/components/ui/DataTable";
import { Initials } from "@/components/ui/Initials";
import { Panel } from "@/components/ui/Panel";
import { Tag } from "@/components/ui/Tag";
import styles from "@/components/ui/ui.module.css";
import { requirePage, STAFF } from "@/features/auth/guard";
import { listSessions } from "@/features/sessions/repo";
import { buildToday } from "@/features/today/items";
import { greeting, howItIsGoing, waited } from "@/features/today/rules";
import { loadToday } from "@/features/today/waiting";
import { fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatIstDate, formatIstDateTime, formatIstTime, istDay } from "@/lib/format";

export default async function TodayPage() {
  const page = await requirePage({ roles: STAFF });
  const { dict, user } = page;
  const text = dict.today;
  const locale = dict.brand.dateLocale;
  const today = istDay();
  const month = today.slice(0, 7);
  const data = await withUserDb(user.id, async (client) => ({
    ...(await loadToday(client, month)),
    sessions: await listSessions(
      client,
      "(f.starts_at AT TIME ZONE 'Asia/Kolkata')::date = $1 AND f.outcome <> 'cancelled'",
      [today],
      "ASC"
    ),
    next: await listSessions(client, "f.outcome = 'to_come'", [], "ASC", 1),
  }));
  const { decisions, resting } = buildToday(data, user.role === "admin", dict);
  const next = data.next[0];

  return (
    <AppShell page={page} title={dict.nav.today} waiting={decisions.length}>
      <div className="title-row">
        <h1>{greeting(user.fullName, dict)}</h1>
      </div>
      <div className="split">
        <div className="split-main">
          <Panel id="decisions" title={text.decisions} about={dict.panels.decisions}>
            {decisions.length > 0 ? (
              <ul className="plain-list">
                {decisions.map((item, index) => (
                  <li key={item.id} className="stack-8">
                    <div className={styles.userText}>
                      <h3 className={styles.entryTitle}>{item.title}</h3>
                      <p className="muted-text">{fill(text.itemLine, { detail: item.detail, waited: waited(item.since, dict) })}</p>
                    </div>
                    <TodayActions
                      actions={item.actions}
                      links={item.links ?? []}
                      about={item.title}
                      undoLabel={dict.common.undo}
                      failedText={dict.errors.noAnswer}
                      mainFirst={index === 0}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.userText}>
                {text.nothing}{" "}
                {next ? (
                  <AppLink href={`/sessions/${next.id}`}>
                    {fill(text.nextIs, { title: next.title, when: formatIstDateTime(next.startsAt, locale) })}
                  </AppLink>
                ) : (
                  text.noNext
                )}
              </p>
            )}
          </Panel>
          {resting.length > 0 ? (
            <Panel id="resting" title={text.resting} about={dict.panels.resting}>
              <ul className="plain-list">
                {resting.map((session) => (
                  <li key={session.id} className={styles.userText}>
                    <AppLink href={`/sessions/${session.id}`}>{session.title}</AppLink>
                    <p className="muted-text">
                      {session.startupName}
                      {dict.brand.stop}{" "}
                      {fill(text.remindedOn, {
                        name: session.mentorName ?? dict.page.formerMentor,
                        date: formatIstDate(session.nudgedAt ?? session.endsAt, locale),
                      })}
                    </p>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
        <Panel id="sessions" title={text.todaysSessions} about={dict.panels.todaySessions} className="split-side">
          {data.sessions.length > 0 ? (
            <ul className="plain-list">
              {data.sessions.map((session) => (
                <li key={session.id} className="person">
                  <Initials name={session.mentorName ?? dict.page.formerMentor} />
                  <div>
                    <p>
                      {formatIstTime(session.startsAt, locale)}, <AppLink href={`/sessions/${session.id}`}>{session.title}</AppLink>
                    </p>
                    <p className="muted-text">
                      {session.startupName}, {session.mentorName ?? dict.page.formerMentor}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted-text">{text.noneToday}</p>
          )}
        </Panel>
      </div>
      <Panel id="startups" title={dict.startups.title} about={dict.panels.todayStartups}>
        {data.startups.length > 0 ? (
          <DataTable
            id="today-startups"
            caption={text.tableCaption}
            captionHidden
            rows={data.startups}
            getRowKey={(row) => row.id}
            columns={[
              {
                key: "name",
                header: dict.startups.startup,
                isRowHeader: true,
                render: (row) => <AppLink href={`/startups/${row.id}`}>{row.name}</AppLink>,
              },
              {
                key: "count",
                header: dict.startups.sessionsThisMonth,
                numeric: true,
                render: (row) => (
                  <AppLink
                    href={`/reports/list?month=${month}&count=planned&by=startup&value=${row.id}`}
                    aria-label={`${dict.startups.sessionsThisMonth}, ${row.name}: ${row.planned}`}
                  >
                    {row.planned}
                  </AppLink>
                ),
              },
              {
                key: "next",
                header: dict.startups.nextSession,
                render: (row) => (row.nextAt ? formatIstDateTime(row.nextAt, locale) : dict.startups.noneYet),
              },
              {
                key: "going",
                state: true,
                header: text.going,
                render: (row) => {
                  const going = howItIsGoing(row, dict);
                  // What is wrong on one line, and why on the next.
                  return going.attention ? (
                    <div>
                      <Tag tone="attention">{text.attention}</Tag>
                      <p className="muted-text">{going.text}</p>
                    </div>
                  ) : (
                    going.text
                  );
                },
              },
            ]}
          />
        ) : (
          <p className="muted-text">{dict.startups.emptyBody}</p>
        )}
      </Panel>
    </AppShell>
  );
}
