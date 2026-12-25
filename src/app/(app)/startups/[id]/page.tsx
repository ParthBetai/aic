import { notFound } from "next/navigation";
import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { AppLink } from "@/components/ui/AppLink";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Disclosure } from "@/components/ui/Disclosure";
import { TextAreaField, TextField } from "@/components/ui/Field";
import { Initials } from "@/components/ui/Initials";
import { Tag } from "@/components/ui/Tag";
import styles from "@/components/ui/ui.module.css";
import { isUuid, requirePage, STAFF } from "@/features/auth/guard";
import { listAssignments } from "@/features/mentoring/repo";
import { listPhones } from "@/features/people/repo";
import { listSessions } from "@/features/sessions/repo";
import {
  getStartup,
  listFigures,
  listFounders,
  listTimeline,
  type TimelineEntry,
} from "@/features/startups/repo";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatInr, formatIstDate, formatIstDateTime } from "@/lib/format";

const NEXT_LIMIT = 5;
const SHOW = ["all", "sessions", "stages"] as const;
type Show = (typeof SHOW)[number];

function timelineLine(entry: TimelineEntry, dict: Dictionary): string {
  const text = dict.startups;
  if (entry.kind === "stage") return entry.byName ? fill(text.stageBy, { name: entry.byName }) : text.stageNoName;
  if (entry.outcome === "cancelled") return fill(text.resultCancelled, { reason: entry.cancelReason ?? "" });
  if (entry.outcome === "missed") return text.resultMissed;
  if (entry.outcome === "needs_update") return text.resultNeedsUpdate;
  return entry.note ?? text.resultNoNotes;
}

function stageTitle(entry: Extract<TimelineEntry, { kind: "stage" }>, dict: Dictionary): string {
  const to = dict.values.stage[entry.toStage];
  return entry.fromStage
    ? fill(dict.startups.stageMoved, { from: dict.values.stage[entry.fromStage], to })
    : fill(dict.startups.stageStarted, { to });
}

export default async function StartupPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ show?: string }>;
}) {
  const { id } = await params;
  const wanted = (await searchParams).show;
  const showing: Show = SHOW.find((value) => value === wanted) ?? "all";
  const page = await requirePage();
  const { dict, user } = page;
  if (!isUuid(id)) notFound();

  const data = await withUserDb(user.id, async (client) => {
    const startup = await getStartup(client, id);
    if (!startup) return null;
    const founders = await listFounders(client, id);
    const mentors = (await listAssignments(client, { startupId: id })).filter((assignment) => assignment.live);
    return {
      startup,
      founders,
      mentors,
      phones: STAFF.includes(user.role)
        ? await listPhones(client, [...founders.map((founder) => founder.id), ...mentors.map((mentor) => mentor.mentorId)])
        : null,
      timeline: await listTimeline(client, id, showing),
      upcoming: await listSessions(client, "f.startup_id = $1 AND f.outcome = 'to_come'", [id], "ASC", NEXT_LIMIT),
      figures: await listFigures(client, id),
    };
  });
  if (!data) notFound();
  const { startup, timeline, upcoming, founders, mentors, phones, figures } = data;

  const text = dict.startups;
  const isStaff = STAFF.includes(user.role);
  // A specialist is told nothing here, not even that the section is empty.
  const seesFigures =
    user.role !== "mentor" || mentors.some((mentor) => mentor.mentorId === user.id && mentor.kind === "anchor");
  const path = `/startups/${id}`;
  const phoneOf = (personId: string) => {
    const phone = phones?.get(personId);
    return phone ? (
      <p>
        <a href={`tel:${phone.replace(/[^+\d]/g, "")}`}>{phone}</a>
      </p>
    ) : null;
  };
  const filterLabel: Record<Show, string> = { all: text.showAll, sessions: text.showSessions, stages: text.showStages };

  return (
    <AppShell page={page} title={startup.name} active="startups" returnTo={path}>
      <div className="stack-12">
        <h1 className={styles.userText}>{startup.name}</h1>
        <p className={styles.userText}>{startup.synopsis || text.noSynopsis}</p>
        <div className="row-wrap">
          <Tag>{dict.values.stage[startup.stage]}</Tag>
          <Tag>{dict.values.vertical[startup.vertical]}</Tag>
          <Tag>{startup.cohortName}</Tag>
          <Tag>{dict.values.productStatus[startup.productStatus]}</Tag>
          {startup.status === "active" ? null : (
            <Tag tone="attention">{dict.values.startupStatus[startup.status]}</Tag>
          )}
        </div>
        {user.role === "mentor" ? null : (
          <div className="row-wrap">
            {isStaff ? <ButtonLink href={`/sessions/new?startup=${id}`}>{dict.sessions.schedule}</ButtonLink> : null}
            <AppLink href={`${path}/edit`}>{text.edit}</AppLink>
          </div>
        )}
      </div>

      <div className={styles.split}>
        <section className={`stack-16 ${styles.splitMain}`} aria-labelledby="timeline-heading">
          <h2 id="timeline-heading">{text.timeline}</h2>
          <nav aria-label={text.timeline} className="row-wrap">
            {SHOW.map((value) => (
              <AppLink
                key={value}
                href={value === "all" ? path : `${path}?show=${value}`}
                scroll={false}
                className={styles.filterLink ?? ""}
                {...(value === showing ? { "aria-current": "true" as const } : {})}
              >
                {filterLabel[value]}
              </AppLink>
            ))}
          </nav>
          {timeline.length > 0 ? (
            <ol className={styles.plainList}>
              {timeline.map((entry) => (
                <li key={entry.id} className="stack-4">
                  <p className="muted-text">{formatIstDate(entry.at, dict.brand.dateLocale)}</p>
                  <h3 className={styles.entryTitle}>
                    {entry.kind === "session" ? (
                      <AppLink href={`/sessions/${entry.id}`}>{entry.title}</AppLink>
                    ) : (
                      stageTitle(entry, dict)
                    )}
                  </h3>
                  <p className={styles.oneLine}>{timelineLine(entry, dict)}</p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted-text">{text.timelineEmpty}</p>
          )}
        </section>

        <div className={`stack-32 ${styles.splitSide}`}>
          <section className="stack-8" aria-labelledby="next-heading">
            <h2 id="next-heading" className={styles.sideHeading}>
              {text.next}
            </h2>
            {upcoming.length > 0 ? (
              <ul className={styles.plainList}>
                {upcoming.map((session) => (
                  <li key={session.id}>
                    <AppLink href={`/sessions/${session.id}`}>{session.title}</AppLink>
                    <p className="muted-text">{formatIstDateTime(session.startsAt, dict.brand.dateLocale)}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted-text">{text.nextEmpty}</p>
            )}
            {upcoming.length === NEXT_LIMIT ? (
              <p>
                <AppLink href="/sessions">{text.nextAll}</AppLink>
              </p>
            ) : null}
          </section>

          <section className="stack-8" aria-labelledby="people-heading">
            <h2 id="people-heading" className={styles.sideHeading}>
              {dict.page.people}
            </h2>
            <ul className={styles.plainList}>
              {founders.map((founder) => (
                <li key={founder.id} className={styles.person}>
                  <Initials name={founder.name} />
                  <div>
                    <p>{founder.name}</p>
                    <p className="muted-text">{text.founder}</p>
                    {phoneOf(founder.id)}
                  </div>
                </li>
              ))}
              {mentors.map((mentor) => (
                <li key={mentor.id} className={styles.person}>
                  <Initials name={mentor.mentorName ?? "?"} warm />
                  <div>
                    <p>
                      {isStaff ? (
                        <AppLink href={`/mentors/${mentor.mentorId}`}>{mentor.mentorName}</AppLink>
                      ) : (
                        (mentor.mentorName ?? dict.values.kind[mentor.kind])
                      )}
                    </p>
                    <p className="muted-text">
                      {[dict.values.kind[mentor.kind], mentor.expertise.join(", ")].filter(Boolean).join(": ")}
                    </p>
                    <p className="muted-text">
                      {fill(dict.mentors.until, { date: formatIstDate(mentor.endsOn, dict.brand.dateLocale) })}
                    </p>
                    {phoneOf(mentor.mentorId)}
                  </div>
                </li>
              ))}
              <li className={styles.person}>
                <Initials name={startup.managerName ?? "?"} />
                <div>
                  <p>{startup.managerName ?? text.noManager}</p>
                  <p className="muted-text">{text.manager}</p>
                </div>
              </li>
            </ul>
            {isStaff ? (
              <Disclosure summary={dict.requests.askTitle}>
                <ApiForm
                  action="/api/requests"
                  values={{ startupId: id }}
                  submitLabel={dict.requests.findTitle}
                  failedText={dict.errors.notSaved}
                  variant="secondary"
                >
                  <TextAreaField
                    id="need"
                    name="need"
                    label={dict.requests.need}
                    hint={dict.requests.needHint}
                    maxLength={1000}
                    required
                    requiredText={dict.common.required}
                  />
                </ApiForm>
              </Disclosure>
            ) : null}
            {user.role === "admin" ? (
              <Disclosure summary={text.inviteFounder}>
                <p className="muted-text">{text.inviteFounderIntro}</p>
                <ApiForm
                  action="/api/auth/invitations"
                  values={{ role: "founder", startupId: id }}
                  submitLabel={text.inviteButton}
                  successText={dict.auth.inviteSent}
                  failedText={dict.auth.inviteFailed}
                  variant="secondary"
                  reset
                >
                  <TextField
                    id="founder-email"
                    name="email"
                    type="email"
                    autoComplete="off"
                    label={dict.auth.emailLabel}
                    required
                    requiredText={dict.common.required}
                  />
                </ApiForm>
              </Disclosure>
            ) : null}
          </section>

          {seesFigures ? (
            <section className="stack-8" aria-labelledby="figures-heading">
              <h2 id="figures-heading" className={styles.sideHeading}>
                {text.figures}
              </h2>
              {figures.length > 0 ? (
                <ul className={styles.plainList}>
                  {figures.map((row) => (
                    <li key={row.year}>
                      <h3 className={styles.entryTitle}>{row.year}</h3>
                      <dl className={`${styles.facts} ${styles.factsNumbers}`}>
                        <dt>{text.revenue}</dt>
                        <dd className="numeric">{formatInr(BigInt(row.revenue))}</dd>
                        <dt>{text.funding}</dt>
                        <dd className="numeric">{formatInr(BigInt(row.funding))}</dd>
                      </dl>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>{text.figuresEmpty}</p>
              )}
              <p className="muted-text">{text.figuresWho}</p>
              {user.role === "mentor" ? null : (
                <Disclosure summary={text.editFigures}>
                  <ApiForm
                    action={`/api/startups/${id}/figures`}
                    submitLabel={text.saveFigures}
                    failedText={dict.errors.notSaved}
                    variant="secondary"
                  >
                    <TextField id="year" name="year" label={text.year} placeholder="2026-27" required requiredText={dict.common.required} />
                    <TextField
                      id="revenue"
                      name="revenue"
                      inputMode="numeric"
                      label={text.revenue}
                      hint={text.rupeesHint}
                      required
                      requiredText={dict.common.required}
                    />
                    <TextField
                      id="funding"
                      name="funding"
                      inputMode="numeric"
                      label={text.funding}
                      hint={text.rupeesHint}
                      required
                      requiredText={dict.common.required}
                    />
                  </ApiForm>
                </Disclosure>
              )}
            </section>
          ) : null}
        </div>
      </div>
    </AppShell>
  );
}
