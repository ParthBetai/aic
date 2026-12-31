import { AppShell } from "@/components/app/AppShell";
import lists from "@/components/app/lists.module.css";
import { SessionTable } from "@/components/app/SessionTable";
import { AppLink } from "@/components/ui/AppLink";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { EmptyState } from "@/components/ui/EmptyState";
import { Initials } from "@/components/ui/Initials";
import { Panel } from "@/components/ui/Panel";
import styles from "@/components/ui/ui.module.css";
import { requirePage, STAFF } from "@/features/auth/guard";
import { isListed, isOpen, listRequests } from "@/features/requests/repo";
import { listEndedNotes, listSessions } from "@/features/sessions/repo";
import { withUserDb } from "@/lib/db";
import { fill } from "@/i18n/fill";
import { formatIstDate } from "@/lib/format";

const PAST_LIMIT = 50;

export default async function SessionsPage() {
  const page = await requirePage();
  const { dict, user } = page;
  const { needsUpdate, upcoming, past, endedNotes, requests } = await withUserDb(user.id, async (client) => ({
    needsUpdate: await listSessions(client, "f.outcome = 'needs_update'", [], "ASC"),
    upcoming: await listSessions(client, "f.outcome = 'to_come'", [], "ASC"),
    past: await listSessions(client, "f.outcome IN ('held', 'missed', 'cancelled')", [], "DESC", PAST_LIMIT),
    endedNotes: user.role === "mentor" ? await listEndedNotes(client) : [],
    requests: STAFF.includes(user.role) ? (await listRequests(client)).filter((request) => isListed(request)) : [],
  }));
  const text = dict.sessions;
  const isStaff = STAFF.includes(user.role);

  return (
    <AppShell page={page} title={text.title}>
      {requests.length > 0 ? (
        <Panel id="requests" title={dict.requests.open} about={dict.panels.helpRequests}>
          <ul className={`plain-list ${lists.roomy}`}>
            {requests.map((request) => (
              <li key={request.id} className={`person ${lists.withEnd}`}>
                <Initials name={request.startupName} kind="startup" />
                <div className={styles.userText}>
                  <AppLink href={`/requests/${request.id}`}>{request.need}</AppLink>
                  <p className="muted-text">
                    {request.startupName}
                    {dict.brand.stop}{" "}
                    {fill(dict.requests.forStaff[request.state], {
                      name: request.mentorName ?? dict.page.formerMentor,
                      date: formatIstDate(request.since, dict.brand.dateLocale),
                      reason: request.declineReason ?? "",
                    })}
                  </p>
                </div>
                {/* Not while a mentor has it to answer, and only an admin decides about a proposal. */}
                {isOpen(request) && request.state !== "asked" && (request.state !== "approve" || user.role === "admin") ? (
                  <div>
                    <ButtonLink href={`/requests/${request.id}`} variant="secondary" aria-label={`${dict.requests.choose}: ${request.need}`}>
                      {dict.requests.choose}
                    </ButtonLink>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
      {needsUpdate.length + upcoming.length + past.length === 0 ? (
        <EmptyState title={text.emptyTitle} body={isStaff ? text.emptyBodyStaff : text.emptyBody} />
      ) : null}
      {needsUpdate.length > 0 ? (
        <Panel id="needs" title={text.needsUpdate} about={text.needsUpdateIntro} showAbout>
          <SessionTable id="needs" caption={text.needsUpdate} captionHidden rows={needsUpdate} role={user.role} dict={dict} />
        </Panel>
      ) : null}
      {upcoming.length > 0 ? (
        <Panel id="coming" title={text.upcoming} about={dict.panels.planned}>
          <SessionTable id="upcoming" caption={text.upcoming} captionHidden rows={upcoming} role={user.role} dict={dict} />
        </Panel>
      ) : null}
      {past.length > 0 ? (
        <Panel id="earlier" title={text.past} about={dict.panels.earlier}>
          {past.length === PAST_LIMIT ? <p>{text.pastLimit}</p> : null}
          <SessionTable id="past" caption={text.past} captionHidden rows={past} role={user.role} dict={dict} />
        </Panel>
      ) : null}
      {endedNotes.length > 0 ? (
        <Panel id="ended" title={text.endedNotes} about={text.endedNotesIntro} showAbout>
          <ul className="plain-list">
            {endedNotes.map((note) => (
              <li key={note.id} className="stack-4">
                <p className="muted-text">{formatIstDate(note.recordedAt, dict.brand.dateLocale)}</p>
                <p className={styles.userText}>{note.body}</p>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </AppShell>
  );
}
