import { notFound } from "next/navigation";
import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { AppLink } from "@/components/ui/AppLink";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { Disclosure } from "@/components/ui/Disclosure";
import { TextAreaField, TextField } from "@/components/ui/Field";
import { Initials } from "@/components/ui/Initials";
import { Tag } from "@/components/ui/Tag";
import { Panel } from "@/components/ui/Panel";
import records from "@/components/app/records.module.css";
import styles from "@/components/ui/ui.module.css";
import { isUuid, requirePage, STAFF } from "@/features/auth/guard";
import { listAssignments } from "@/features/mentoring/repo";
import { listPhones } from "@/features/people/repo";
import { listSessions } from "@/features/sessions/repo";
import { getStartup, listFigures, listFounders, listTimeline, type TimelineEntry } from "@/features/startups/repo";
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
  searchParams: Promise<{ show?: string; ask?: string }>;
}) {
  const { id } = await params;
  const { show: wanted, ask } = await searchParams;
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
  const seesFigures = user.role !== "mentor" || mentors.some((mentor) => mentor.mentorId === user.id && mentor.kind === "anchor");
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
    <AppShell
      page={page}
      title={startup.name}
      lead={startup.synopsis || text.noSynopsis}
      back={user.role === "founder" ? { href: "/home", label: dict.nav.home } : { href: "/startups", label: dict.nav.startups }}
      tag={startup.status === "active" ? null : <Tag tone="attention">{dict.values.startupStatus[startup.status]}</Tag>}
      actions={
        user.role === "mentor" ? null : (
          <>
            {isStaff ? <ButtonLink href={`/sessions/new?startup=${id}`}>{dict.sessions.schedule}</ButtonLink> : null}
            <ButtonLink href={`${path}/edit`} variant={isStaff ? "secondary" : "primary"}>
              {text.edit}
            </ButtonLink>
          </>
        )
      }
    >
      <Panel id="facts" title={dict.panels.factsTitle} about={dict.panels.startupFacts} hideTitle>
        <dl className="strip">
          {[
            [text.stage, dict.values.stage[startup.stage]],
            [text.vertical, dict.values.vertical[startup.vertical]],
            [text.cohort, startup.cohortName],
            [text.productStatus, dict.values.productStatus[startup.productStatus]],
          ].map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <div className="split">
        <div className="split-main">
          <Panel id="timeline" title={text.timeline} about={dict.panels.timeline}>
            <nav aria-label={text.timeline} className="tabs">
              {SHOW.map((value) => (
                <AppLink
                  key={value}
                  href={value === "all" ? path : `${path}?show=${value}`}
                  scroll={false}
                  className="filter-link"
                  {...(value === showing ? { "aria-current": "true" as const } : {})}
                >
                  {filterLabel[value]}
                </AppLink>
              ))}
            </nav>
            {timeline.length > 0 ? (
              <ol className={records.timeline}>
                {timeline.map((entry) => (
                  <li key={entry.id} className={entry.kind === "session" ? records.met : undefined}>
                    <p className="muted-text">{formatIstDate(entry.at, dict.brand.dateLocale)}</p>
                    <h3 className={styles.entryTitle}>
                      {entry.kind === "session" ? <AppLink href={`/sessions/${entry.id}`}>{entry.title}</AppLink> : stageTitle(entry, dict)}
                    </h3>
                    <p className={records.said}>{timelineLine(entry, dict)}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted-text">{text.timelineEmpty}</p>
            )}
          </Panel>
          {seesFigures ? (
            <Panel id="figures" title={text.figures} about={dict.panels.figures}>
              {figures.length > 0 ? (
                <ul className="plain-list">
                  {figures.map((row) => (
                    <li key={row.year}>
                      <h3 className={styles.entryTitle}>{row.year}</h3>
                      <dl className={records.amounts}>
                        <div>
                          <dt>{text.revenue}</dt>
                          <dd>{formatInr(BigInt(row.revenue))}</dd>
                        </div>
                        <div>
                          <dt>{text.funding}</dt>
                          <dd>{formatInr(BigInt(row.funding))}</dd>
                        </div>
                      </dl>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted-text">{text.figuresEmpty}</p>
              )}
              <p className="muted-text">{text.figuresWho}</p>
              {user.role === "mentor" ? null : (
                <Disclosure summary={text.editFigures}>
                  <ApiForm
                    action={`/api/startups/${id}/figures`}
                    submitLabel={text.saveFigures}
                    failedText={dict.errors.notSaved}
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
            </Panel>
          ) : null}
        </div>

        <div className="split-side">
          <Panel id="next" title={text.next} about={dict.panels.next}>
            {upcoming.length > 0 ? (
              <ul className="plain-list">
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
          </Panel>

          <Panel id="people" title={dict.page.people} about={dict.panels.startupPeople}>
            <ul className="plain-list">
              {founders.map((founder) => (
                <li key={founder.id} className="person">
                  <Initials name={founder.name} />
                  <div>
                    <p>{founder.name}</p>
                    <p className="muted-text">{text.founder}</p>
                    {phoneOf(founder.id)}
                  </div>
                </li>
              ))}
              {mentors.map((mentor) => (
                <li key={mentor.id} className="person">
                  <Initials name={mentor.mentorName ?? "?"} />
                  <div>
                    <p>
                      {isStaff ? (
                        <AppLink href={`/mentors/${mentor.mentorId}`}>{mentor.mentorName}</AppLink>
                      ) : (
                        (mentor.mentorName ?? dict.values.kind[mentor.kind])
                      )}
                    </p>
                    <p className="muted-text">{[dict.values.kind[mentor.kind], mentor.expertise.join(", ")].filter(Boolean).join(": ")}</p>
                    <p className="muted-text">{fill(dict.mentors.until, { date: formatIstDate(mentor.endsOn, dict.brand.dateLocale) })}</p>
                    {phoneOf(mentor.mentorId)}
                  </div>
                </li>
              ))}
              <li className="person">
                <Initials name={startup.managerName ?? "?"} />
                <div>
                  <p>{startup.managerName ?? text.noManager}</p>
                  <p className="muted-text">{text.manager}</p>
                </div>
              </li>
            </ul>
            {isStaff ? (
              <div>
                <Disclosure id="find-heading" summary={dict.requests.askTitle} open={ask === "1"}>
                  <ApiForm
                    action="/api/requests"
                    values={{ startupId: id }}
                    submitLabel={dict.requests.findTitle}
                    failedText={dict.errors.notSaved}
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
                {user.role === "admin" ? (
                  <Disclosure summary={text.inviteFounder}>
                    <p className="muted-text">{text.inviteFounderIntro}</p>
                    <ApiForm
                      action="/api/auth/invitations"
                      values={{ role: "founder", startupId: id }}
                      submitLabel={text.inviteButton}
                      successText={dict.auth.inviteSent}
                      failedText={dict.auth.inviteFailed}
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
              </div>
            ) : null}
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}
