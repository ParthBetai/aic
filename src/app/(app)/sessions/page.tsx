import { AppShell } from "@/components/app/AppShell";
import { SessionTable } from "@/components/app/SessionTable";
import { AppLink } from "@/components/ui/AppLink";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { EmptyState } from "@/components/ui/EmptyState";
import styles from "@/components/ui/ui.module.css";
import { requirePage, STAFF } from "@/features/auth/guard";
import { listRequests } from "@/features/requests/repo";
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
    requests: STAFF.includes(user.role)
      ? (await listRequests(client)).filter((r) => !["accepted", "declined", "withdrawn"].includes(r.state))
      : [],
  }));
  const text = dict.sessions;
  const isStaff = STAFF.includes(user.role);

  return (
    <AppShell page={page} title={text.title} active="sessions" returnTo="/sessions">
      <div className="stack-12">
        <h1>{text.title}</h1>
        {isStaff ? (
          <div className="row-wrap">
            <ButtonLink href="/sessions/new">{text.schedule}</ButtonLink>
            <AppLink href="/mentors">{dict.mentors.title}</AppLink>
          </div>
        ) : null}
      </div>

      {requests.length > 0 ? (
        <section className="stack-8" aria-labelledby="requests-heading">
          <h2 id="requests-heading">{dict.requests.open}</h2>
          <ul className={`${styles.plainList} ${styles.narrow}`}>
            {requests.map((request) => (
              <li key={request.id} className={styles.userText}>
                <AppLink href={`/requests/${request.id}`}>{request.need}</AppLink>
                <p className="muted-text">
                  {request.startupName}.{" "}
                  {fill(dict.requests.forStaff[request.state], {
                    name: request.mentorName ?? dict.page.formerMentor,
                    date: formatIstDate(request.since, dict.brand.dateLocale),
                    reason: "",
                  })}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {needsUpdate.length + upcoming.length + past.length === 0 ? (
        <EmptyState title={text.emptyTitle} body={isStaff ? text.emptyBodyStaff : text.emptyBody} />
      ) : null}
      {needsUpdate.length > 0 ? (
        <section className="stack-12" aria-labelledby="needs-heading">
          <h2 id="needs-heading">{text.needsUpdate}</h2>
          <p className="muted-text">{text.needsUpdateIntro}</p>
          <SessionTable id="needs" caption={text.needsUpdate} captionHidden rows={needsUpdate} dict={dict} />
        </section>
      ) : null}
      {upcoming.length > 0 ? (
        <section className="stack-12" aria-labelledby="upcoming-heading">
          <h2 id="upcoming-heading">{text.upcoming}</h2>
          <SessionTable id="upcoming" caption={text.upcoming} captionHidden rows={upcoming} dict={dict} />
        </section>
      ) : null}
      {past.length > 0 ? (
        <section className="stack-12" aria-labelledby="past-heading">
          <h2 id="past-heading">{text.past}</h2>
          {past.length === PAST_LIMIT ? <p className="muted-text">{text.pastLimit}</p> : null}
          <SessionTable id="past" caption={text.past} captionHidden rows={past} dict={dict} />
        </section>
      ) : null}
      {endedNotes.length > 0 ? (
        <section className={`stack-12 ${styles.narrow}`} aria-labelledby="ended-heading">
          <h2 id="ended-heading">{text.endedNotes}</h2>
          <p className="muted-text">{text.endedNotesIntro}</p>
          <ul className={styles.plainList}>
            {endedNotes.map((note) => (
              <li key={note.id} className="stack-4">
                <p className="muted-text">{formatIstDate(note.recordedAt, dict.brand.dateLocale)}</p>
                <p className={styles.userText}>{note.body}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </AppShell>
  );
}
