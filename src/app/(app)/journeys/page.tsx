import { AppShell } from "@/components/app/AppShell";
import { JourneyBoard } from "@/components/app/JourneyBoard";
import { MonthSessions } from "@/components/app/MonthSessions";
import { Rings } from "@/components/app/Rings";
import { TONE } from "@/components/app/SessionTable";
import { AppLink } from "@/components/ui/AppLink";
import { EmptyState } from "@/components/ui/EmptyState";
import { Panel } from "@/components/ui/Panel";
import { RoundLink } from "@/components/ui/Round";
import styles from "@/components/ui/ui.module.css";
import { requirePage, STAFF } from "@/features/auth/guard";
import { buildBoard, taskNames, TASKS } from "@/features/journeys/board";
import { loadJourneys } from "@/features/journeys/repo";
import { fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatIstSoon, formatIstTime, formatMonth, istDay } from "@/lib/format";

export default async function JourneysPage() {
  const page = await requirePage();
  const { dict, user } = page;
  const text = dict.journeys;
  const month = istDay().slice(0, 7);
  const monthName = formatMonth(month, dict.brand.dateLocale);
  const data = await withUserDb(user.id, (client) => loadJourneys(client, month));
  const isStaff = STAFF.includes(user.role);
  const total = data.counts?.planned ?? 0;
  const ring = (key: "held" | "to_come") => {
    const value = data.counts?.[key] ?? 0;
    const name = dict.values.outcome[key];
    return {
      key,
      name,
      value,
      share: fill(text.share, { n: value, total }),
      label: fill(text.ring, { what: name, n: value, total }),
      href: `/reports/list?month=${month}&count=${key}`,
    };
  };
  const tools = (
    <>
      {isStaff ? (
        <>
          <RoundLink icon="plus" line href="/sessions/new" label={dict.sessions.schedule} />
          <RoundLink icon="print" line href={`/reports?month=${month}`} label={dict.nav.reports} />
        </>
      ) : null}
      <RoundLink icon="calendar" line href="/sessions" label={dict.home.allSessions} />
    </>
  );

  return (
    <AppShell page={page} title={text.title}>
      <div className="title-row">
        <h1>{text.title}</h1>
      </div>
      {data.startups.length > 0 ? (
        <JourneyBoard
          board={buildBoard(data, user, dict)}
          tasks={TASKS[user.role]}
          names={taskNames(dict)}
          labels={text}
          headings={{ startups: dict.startups.title, mentors: dict.mentors.title }}
          undoLabel={dict.common.undo}
          failedText={dict.errors.noAnswer}
          tools={tools}
        />
      ) : (
        <EmptyState title={dict.startups.emptyTitle} body={text.empty} />
      )}
      <div className="pair table-first">
        <Panel id="month" title={fill(text.month, { month: monthName })} tools={tools}>
          {total > 0 ? (
            <MonthSessions
              userId={user.id}
              caption={fill(text.month, { month: monthName })}
              rows={data.sessions
                .filter((session) => session.month === month)
                .reverse()
                .map((session) => ({
                  id: session.id,
                  title: session.title,
                  status: dict.values.outcome[session.outcome],
                  tone: TONE[session.outcome],
                  starts: formatIstSoon(session.startsAt, dict.brand.dateLocale),
                  ends: formatIstTime(session.endsAt, dict.brand.dateLocale),
                  mentor: session.mentorName ?? dict.page.formerMentor,
                }))}
              labels={{
                star: text.star,
                session: dict.sessions.session,
                status: dict.common.status,
                starts: text.starts,
                ends: text.ends,
                mentor: dict.sessions.mentor,
              }}
            />
          ) : (
            <p>{text.monthEmpty}</p>
          )}
        </Panel>
        <Panel id="going" title={fill(text.going, { month: monthName })} tools={tools}>
          <Rings rings={[ring("held"), ring("to_come")]} total={total} />
          {total > 0 ? (
            <div className="row-wrap">
              {(["planned", "missed", "needs_update"] as const).map((key) => (
                <AppLink key={key} href={`/reports/list?month=${month}&count=${key}`} className={styles.filterLink ?? ""}>
                  {fill(dict.frame.count, { what: dict.reports[key], n: data.counts?.[key] ?? 0 })}
                </AppLink>
              ))}
            </div>
          ) : null}
        </Panel>
      </div>
    </AppShell>
  );
}
