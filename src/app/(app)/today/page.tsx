import { AppShell } from "@/components/app/AppShell";
import lists from "@/components/app/lists.module.css";
import { NextSessions } from "@/components/app/NextSessions";
import { TodayActions } from "@/components/app/TodayActions";
import { AppLink } from "@/components/ui/AppLink";
import { SessionCount, unitOf } from "@/components/ui/SessionCount";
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
import { count, fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatIstDate, formatIstSoon, istDay } from "@/lib/format";

const DAY = "(f.starts_at AT TIME ZONE 'Asia/Kolkata')::date";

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
      // Today's, and all of the next two days on which something is planned.
      `${DAY} = $1 AND f.outcome <> 'cancelled' OR f.outcome = 'to_come' AND ${DAY} IN
         (SELECT DISTINCT ${DAY} FROM session_facts f WHERE f.outcome = 'to_come' AND ${DAY} > $1 ORDER BY 1 LIMIT 2)`,
      [today],
      "ASC"
    ),
  }));
  const { decisions, resting } = buildToday(data, user.role === "admin", dict);
  const todays = data.sessions.filter((session) => istDay(session.startsAt) === today);

  return (
    <AppShell
      page={page}
      title={dict.nav.today}
      heading={greeting(user.fullName, dict)}
      lead={
        <>
          <span>{count(decisions.length, text.leadWaiting)}</span> <span>{count(todays.length, text.leadToday)}</span>
        </>
      }
      waiting={decisions.length}
      here="/today"
      tall
    >
      <div className="split">
        <div className="split-main">
          <Panel id="decisions" title={text.decisions} about={dict.panels.decisions}>
            {decisions.length > 0 ? (
              <ul className={`plain-list ${lists.roomy}`}>
                {decisions.map((item, index) => (
                  <li key={item.id} className="person">
                    <Initials {...item.who} />
                    <div className="stack-16">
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
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted-text">{text.nothing}</p>
            )}
          </Panel>
          {resting.length > 0 ? (
            <Panel id="resting" title={text.resting} about={dict.panels.resting}>
              <ul className="plain-list">
                {resting.map((session) => (
                  <li key={session.id} className="person">
                    <Initials name={session.mentorName ?? dict.page.formerMentor} />
                    <div className={styles.userText}>
                      <AppLink href={`/sessions/${session.id}`}>{session.title}</AppLink>
                      <p className="muted-text">
                        {session.startupName}
                        {dict.brand.stop}{" "}
                        {fill(text.remindedOn, {
                          name: session.mentorName ?? dict.page.formerMentor,
                          date: formatIstDate(session.nudgedAt ?? session.endsAt, locale),
                        })}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
        <Panel id="sessions" title={text.nextSessions} about={dict.panels.todaySessions} className="split-side">
          <NextSessions sessions={data.sessions} dict={dict} />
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
                width: 360,
                render: (row) => (
                  <div className="person">
                    <Initials name={row.name} kind="startup" />
                    <AppLink href={`/startups/${row.id}`}>{row.name}</AppLink>
                  </div>
                ),
              },
              {
                key: "count",
                header: dict.startups.sessionsThisMonth,
                numeric: true,
                wideOnly: true,
                width: 180,
                render: (row) => (
                  <AppLink
                    href={`/reports/list?month=${month}&count=planned&by=startup&value=${row.id}`}
                    aria-label={`${dict.startups.sessionsThisMonth}, ${row.name}: ${unitOf(row.planned, dict.startups.unit)}`}
                  >
                    <SessionCount n={row.planned} unit={dict.startups.unit} />
                  </AppLink>
                ),
              },
              {
                key: "next",
                header: dict.startups.nextSession,
                width: 170,
                render: (row) => (row.nextAt ? formatIstSoon(row.nextAt, locale) : dict.startups.noneYet),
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
