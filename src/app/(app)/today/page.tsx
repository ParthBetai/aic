import { AppShell } from "@/components/app/AppShell";
import { TodayActions } from "@/components/app/TodayActions";
import { AppLink } from "@/components/ui/AppLink";
import { DataTable } from "@/components/ui/DataTable";
import styles from "@/components/ui/ui.module.css";
import { requirePage, STAFF } from "@/features/auth/guard";
import { listDataRequests } from "@/features/privacy/repo";
import { listRequests } from "@/features/requests/repo";
import { listSessions } from "@/features/sessions/repo";
import { buildToday } from "@/features/today/items";
import { listLateSessions, listStartupSummaries, listSuggestedTimes } from "@/features/today/repo";
import { greeting, howItIsGoing, waited } from "@/features/today/rules";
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
    late: await listLateSessions(client),
    suggested: await listSuggestedTimes(client),
    startups: await listStartupSummaries(client, month),
    requests: await listRequests(client),
    dataRequests: await listDataRequests(client),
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
    <AppShell page={page} title={dict.nav.today} active="today" returnTo="/today">
      <h1>{greeting(user.fullName, dict)}</h1>
      <div className={`${styles.split} ${styles.splitTwoRows}`}>
        <div className={`stack-32 ${styles.splitMain}`}>
          <section className="stack-8" aria-labelledby="decisions-heading">
            <h2 id="decisions-heading">{text.decisions}</h2>
            {decisions.length > 0 ? (
              <ul className={styles.plainList}>
                {decisions.map((item, index) => (
                  <li key={item.id} className="stack-8">
                    <div className={styles.userText}>
                      <h3 className={styles.entryTitle}>{item.title}</h3>
                      <p className="muted-text">
                        {fill(text.itemLine, { detail: item.detail, waited: waited(item.since, dict) })}
                      </p>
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
          </section>
          {resting.length > 0 ? (
            <section className="stack-8" aria-labelledby="resting-heading">
              <h2 id="resting-heading" className={styles.sideHeading}>
                {text.resting}
              </h2>
              <ul className={styles.plainList}>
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
            </section>
          ) : null}
        </div>
        <section className={`stack-8 ${styles.splitSide}`} aria-labelledby="sessions-heading">
          <h2 id="sessions-heading" className={styles.sideHeading}>
            {text.todaysSessions}
          </h2>
          {data.sessions.length > 0 ? (
            <ul className={styles.plainList}>
              {data.sessions.map((session) => (
                <li key={session.id} className={styles.userText}>
                  <p>
                    {formatIstTime(session.startsAt, locale)},{" "}
                    <AppLink href={`/sessions/${session.id}`}>{session.title}</AppLink>
                  </p>
                  <p className="muted-text">
                    {session.startupName}, {session.mentorName ?? dict.page.formerMentor}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted-text">{text.noneToday}</p>
          )}
        </section>
        <section className={`stack-12 ${styles.splitBelow}`} aria-labelledby="startups-heading">
          <h2 id="startups-heading">{dict.startups.title}</h2>
          {data.startups.length > 0 ? (
            <DataTable
              id="today-startups"
              caption={text.tableCaption}
              rows={data.startups}
              getRowKey={(row) => row.id}
              isRowAttention={(row) => howItIsGoing(row, dict).attention}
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
                { key: "going", header: text.going, render: (row) => howItIsGoing(row, dict).text },
              ]}
            />
          ) : (
            <p className="muted-text">{dict.startups.emptyBody}</p>
          )}
        </section>
      </div>
    </AppShell>
  );
}
