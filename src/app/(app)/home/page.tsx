import { AppShell } from "@/components/app/AppShell";
import lists from "@/components/app/lists.module.css";
import { TodayActions } from "@/components/app/TodayActions";
import { AppLink } from "@/components/ui/AppLink";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Initials } from "@/components/ui/Initials";
import { Panel } from "@/components/ui/Panel";
import styles from "@/components/ui/ui.module.css";
import { requirePage, type PageContext } from "@/features/auth/guard";
import { listAssignments } from "@/features/mentoring/repo";
import { listInvitations, listRequests } from "@/features/requests/repo";
import { listSessions, type SessionRow } from "@/features/sessions/repo";
import { listStartups } from "@/features/startups/repo";
import { listOwnActions } from "@/features/today/repo";
import { greeting } from "@/features/today/rules";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatIstDate, formatIstDateTime, formatIstSoon } from "@/lib/format";

const COMING_UP = 5;

const topOf = (page: PageContext) => ({
  page,
  title: page.dict.nav.home,
  heading: greeting(page.user.fullName, page.dict),
  here: "/home",
  tall: true,
});

/** `who` is the other side of the session, whom the reader wants to know. */
function Coming({ sessions, who, dict }: { sessions: ReadonlyArray<SessionRow>; who: "mentor" | "startup"; dict: Dictionary }) {
  if (sessions.length === 0) return <p className="muted-text">{dict.today.noNext}</p>;
  return (
    <ul className="plain-list">
      {sessions.map((session) => (
        <li key={session.id} className="person">
          {who === "mentor" ? (
            <Initials name={session.mentorName ?? dict.page.formerMentor} />
          ) : (
            <Initials name={session.startupName} kind="startup" />
          )}
          <div>
            <AppLink href={`/sessions/${session.id}`}>{session.title}</AppLink>
            <p className="muted-text">
              {who === "mentor"
                ? fill(dict.journeys.withOn, {
                    name: session.mentorName ?? dict.page.formerMentor,
                    when: formatIstSoon(session.startsAt, dict.brand.dateLocale),
                  })
                : `${session.startupName}, ${formatIstSoon(session.startsAt, dict.brand.dateLocale)}`}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

async function MentorHome({ page }: { page: PageContext }) {
  const { dict, user } = page;
  const text = dict.home;
  const { toWrapUp, invitations, coming, assignments, requests } = await withUserDb(user.id, async (client) => ({
    toWrapUp: await listSessions(client, "f.needs_wrap_up", [], "ASC"),
    invitations: await listInvitations(client),
    coming: await listSessions(client, "f.outcome = 'to_come'", [], "ASC", COMING_UP),
    assignments: (await listAssignments(client, { mentorId: user.id })).filter((assignment) => assignment.live),
    requests: (await listRequests(client)).filter((request) => request.state === "accepted" && request.mentorId === user.id),
  }));
  const until = (endsOn: string) => fill(dict.mentors.until, { date: formatIstDate(endsOn, dict.brand.dateLocale) });
  /** The one need a specialist said yes to. */
  const needFor = (startupId: string) => requests.find((request) => request.startupId === startupId)?.need;
  const next = (
    <Panel id="coming" title={dict.sessions.upcoming} about={dict.panels.coming}>
      <Coming sessions={coming} who="startup" dict={dict} />
    </Panel>
  );
  // With nothing to do the first column would be almost empty.
  const isFree = toWrapUp.length + invitations.length === 0;
  return (
    <AppShell {...topOf(page)}>
      <div className="split">
        <div className="split-main">
          <Panel id="wrap-up" title={text.wrapUp} about={dict.panels.wrapUp}>
            {toWrapUp.length > 0 ? (
              <ul className={`plain-list ${lists.roomy}`}>
                {toWrapUp.map((session, index) => (
                  <li key={session.id} className="person">
                    <Initials name={session.startupName} kind="startup" />
                    <div className="stack-16">
                      <div className={styles.userText}>
                        <h3 className={styles.entryTitle}>{session.title}</h3>
                        <p className="muted-text">
                          {session.startupName}, {formatIstDateTime(session.startsAt, dict.brand.dateLocale)}
                        </p>
                      </div>
                      <div>
                        <ButtonLink
                          href={`/sessions/${session.id}/wrap-up`}
                          variant={index === 0 ? "primary" : "secondary"}
                          aria-label={`${dict.today.writeNotes}: ${session.title}`}
                        >
                          {dict.today.writeNotes}
                        </ButtonLink>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted-text">{text.wrapUpNone}</p>
            )}
          </Panel>
          {invitations.length > 0 ? (
            <Panel id="invitations" title={dict.requests.invitations} about={dict.requests.invitationsIntro} showAbout>
              <ul className={`plain-list ${lists.roomy}`}>
                {invitations.map((invitation, index) => (
                  <li key={invitation.id} className="stack-16">
                    <div className={styles.userText}>
                      <h3 className={styles.entryTitle}>{invitation.need}</h3>
                      <p className="muted-text">
                        {dict.values.stage[invitation.stage]}, {dict.values.vertical[invitation.vertical]}
                        {dict.brand.stop} {fill(dict.requests.askedOn, { date: formatIstDate(invitation.invitedAt, dict.brand.dateLocale) })}
                      </p>
                    </div>
                    <TodayActions
                      actions={[
                        {
                          label: dict.requests.accept,
                          url: `/api/invitations/${invitation.id}`,
                          body: { accept: true },
                          done: dict.requests.acceptedByYou,
                        },
                        {
                          label: dict.requests.refuse,
                          url: `/api/invitations/${invitation.id}`,
                          body: { accept: false },
                          done: dict.requests.refusedByYou,
                        },
                      ]}
                      about={invitation.need}
                      undoLabel={dict.common.undo}
                      failedText={dict.errors.noAnswer}
                      mainFirst={toWrapUp.length === 0 && index === 0}
                    />
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
          {isFree ? next : null}
        </div>
        <div className="split-side">
          {isFree ? null : next}
          <Panel id="startups" title={text.startups} about={dict.panels.homeStartups}>
            {assignments.length > 0 ? (
              <ul className="plain-list">
                {assignments.map((assignment) => (
                  <li key={assignment.id} className="person">
                    <Initials name={assignment.startupName} kind="startup" />
                    <div className={styles.userText}>
                      <AppLink href={`/startups/${assignment.startupId}`}>{assignment.startupName}</AppLink>
                      {assignment.kind === "specialist" && needFor(assignment.startupId) ? (
                        <p>{`“${needFor(assignment.startupId)}”`}</p>
                      ) : null}
                      <p className="muted-text">
                        {dict.values.kind[assignment.kind]}
                        {dict.brand.stop} {until(assignment.endsOn)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted-text">{text.startupsNone}</p>
            )}
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}

async function FounderHome({ page }: { page: PageContext }) {
  const { dict, user } = page;
  const text = dict.home;
  const { actions, coming, startups, mentors } = await withUserDb(user.id, async (client) => ({
    actions: await listOwnActions(client),
    coming: await listSessions(client, "f.outcome = 'to_come'", [], "ASC", 1),
    startups: await listStartups(client),
    mentors: (await listAssignments(client, {})).filter((assignment) => assignment.live),
  }));
  return (
    <AppShell
      {...topOf(page)}
      lead={
        startups.length > 0
          ? startups.map((startup) => (
              <span key={startup.id}>
                <AppLink href={`/startups/${startup.id}`}>{startup.name}</AppLink>{" "}
              </span>
            ))
          : null
      }
    >
      <div className="split">
        <div className="split-main">
          <Panel id="actions" title={text.actions} about={dict.panels.ownActions}>
            {actions.length > 0 ? (
              <ul className={`plain-list ${lists.roomy}`}>
                {actions.map((action) => (
                  <li key={action.id} className={`person ${lists.withEnd}`}>
                    <Initials name={user.fullName} />
                    <div className={styles.userText}>
                      <h3 className={styles.entryTitle}>{action.action}</h3>
                      <p className="muted-text">
                        {fill(text.due, { date: formatIstDate(action.dueOn, dict.brand.dateLocale) })}{" "}
                        <AppLink href={`/sessions/${action.sessionId}`}>{action.sessionTitle}</AppLink>
                      </p>
                    </div>
                    <TodayActions
                      actions={[
                        {
                          label: dict.room.markDone,
                          url: `/api/actions/${action.id}`,
                          body: { done: true },
                          done: dict.room.done,
                          undo: { url: `/api/actions/${action.id}`, body: { done: false } },
                        },
                      ]}
                      about={action.action}
                      undoLabel={dict.common.undo}
                      failedText={dict.errors.noAnswer}
                      mainFirst={false}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted-text">{text.actionsNone}</p>
            )}
          </Panel>
          <Panel id="coming" title={text.nextSession} about={dict.panels.nextSession}>
            <Coming sessions={coming} who="mentor" dict={dict} />
          </Panel>
        </div>
        <div className="split-side">
          <Panel id="mentors" title={text.mentors} about={dict.panels.homeMentors} showAbout>
            {mentors.length > 0 ? (
              <ul className="plain-list">
                {mentors.map((mentor) => (
                  <li key={mentor.id} className="person">
                    <Initials name={mentor.mentorName ?? dict.page.formerMentor} />
                    <div>
                      <p>{mentor.mentorName ?? dict.page.formerMentor}</p>
                      <p className="muted-text">{mentor.headline || mentor.expertise.join(", ")}</p>
                      <p className="muted-text">
                        {dict.values.kind[mentor.kind]}
                        {dict.brand.stop} {fill(dict.mentors.until, { date: formatIstDate(mentor.endsOn, dict.brand.dateLocale) })}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted-text">{text.mentorsNone}</p>
            )}
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}

export default async function HomePage() {
  const page = await requirePage({ roles: ["mentor", "founder"] });
  return page.user.role === "mentor" ? <MentorHome page={page} /> : <FounderHome page={page} />;
}
