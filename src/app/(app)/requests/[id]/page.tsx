import { notFound } from "next/navigation";
import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { AvailabilityList } from "@/components/app/AvailabilityList";
import { AppLink } from "@/components/ui/AppLink";
import { Disclosure } from "@/components/ui/Disclosure";
import { TextAreaField } from "@/components/ui/Field";
import { Message } from "@/components/ui/Message";
import { Panel } from "@/components/ui/Panel";
import { SelectField } from "@/components/ui/SelectField";
import styles from "@/components/ui/ui.module.css";
import { isUuid, requirePage, STAFF } from "@/features/auth/guard";
import { getRequest, listCandidates, type RequestRow } from "@/features/requests/repo";
import { suggestMentors, type Suggestion } from "@/features/requests/suggest";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatIstDate } from "@/lib/format";

const FREE_TIMES_SHOWN = 3;

function whyTheyFit(mentor: Suggestion, request: RequestRow, dict: Dictionary): string {
  const text = dict.requests;
  if (mentor.matches.length > 0) return fill(text.fitExpertise, { what: mentor.matches.join(", ") });
  if (mentor.sameVertical) return fill(text.fitVertical, { vertical: dict.values.vertical[request.vertical] });
  return text.fitNone;
}

const inFull = (n: number, one: string, many: string) => (n === 1 ? one : fill(many, { n }));

export default async function FindMentorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = await requirePage({ roles: STAFF });
  const { dict, user } = page;
  if (!isUuid(id)) notFound();
  const data = await withUserDb(user.id, async (client) => {
    const request = await getRequest(client, id);
    return request ? { request, candidates: await listCandidates(client, request) } : null;
  });
  if (!data) notFound();
  const { request, candidates } = data;

  const text = dict.requests;
  const isAdmin = user.role === "admin";
  const isOpen = !["accepted", "declined", "withdrawn"].includes(request.state);
  const suggestions = suggestMentors(request, candidates);
  // The mentor already proposed is the one an admin came to decide about.
  const shown = [...suggestions].sort((a, b) => Number(b.id === request.mentorId) - Number(a.id === request.mentorId));
  const others = candidates.filter((mentor) => !suggestions.some((suggestion) => suggestion.id === mentor.id));
  const buttonFor = (name: string) =>
    fill(isAdmin ? text.approveAndAsk : text.propose, { name: name.split(" ")[0] ?? name });
  const form = { action: `/api/requests/${id}/mentor`, failedText: dict.errors.notSaved };

  return (
    <AppShell page={page} title={text.findTitle} active="mentoring" returnTo={`/requests/${id}`}>
      <div className="stack-12">
        <h1>{text.findTitle}</h1>
        <blockquote className={`${styles.quote} ${styles.userText}`}>{request.need}</blockquote>
        <p className={styles.userText}>
          <AppLink href={`/startups/${request.startupId}`}>{request.startupName}</AppLink>, {dict.values.stage[request.stage]},{" "}
          {dict.values.vertical[request.vertical]}
          {dict.brand.stop}{" "}
          {fill(text.askedOn, { date: formatIstDate(request.createdAt, dict.brand.dateLocale) })}
        </p>
        <Message tone={request.state === "unanswered" || request.state === "refused" ? "warning" : "info"}>
          {fill(text.forStaff[request.state], {
            name: request.mentorName ?? dict.page.formerMentor,
            date: formatIstDate(request.since, dict.brand.dateLocale),
            reason: request.declineReason ?? "",
          })}
        </Message>
      </div>

      {isOpen ? (
        <section className="stack-16" aria-labelledby="suggestions-heading">
          <h2 id="suggestions-heading">{text.suggestions}</h2>
          {shown.length > 0 ? (
            <ul className={styles.sideBySide}>
              {shown.map((mentor, index) => (
                <li key={mentor.id}>
                  <Panel className={`stack-12 ${styles.userText}`}>
                    <div>
                      <h3>
                        <AppLink href={`/mentors/${mentor.id}`}>{mentor.name}</AppLink>
                      </h3>
                      <p className="muted-text">{mentor.headline || mentor.expertise.join(", ")}</p>
                    </div>
                    <p>{whyTheyFit(mentor, request, dict)}</p>
                    <div>
                      <h4 className={styles.entryTitle}>{text.free}</h4>
                      <AvailabilityList slots={mentor.slots.slice(0, FREE_TIMES_SHOWN)} dict={dict} editable={false} />
                    </div>
                    <div>
                      <h4 className={styles.entryTitle}>{text.load}</h4>
                      <p>{inFull(mentor.startupsNow, text.startupsOne, text.startupsMany)}</p>
                      <p className="muted-text">
                        {mentor.helpedBefore > 0 ? inFull(mentor.helpedBefore, text.helpedOne, text.helpedMany) : text.helpedNever}
                      </p>
                    </div>
                    <ApiForm
                      {...form}
                      values={{ mentorId: mentor.id }}
                      submitLabel={buttonFor(mentor.name)}
                      variant={index === 0 ? "primary" : "secondary"}
                    />
                  </Panel>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted-text">{text.nobody}</p>
          )}
          <div>
            {others.length > 0 ? (
              <Disclosure summary={text.someoneElse}>
                <ApiForm {...form} submitLabel={isAdmin ? text.approveAndAskThem : text.proposeThem} variant="secondary">
                  <SelectField
                    id="mentorId"
                    name="mentorId"
                    label={dict.mentors.mentor}
                    options={[
                      { value: "", label: dict.page.chooseOne },
                      ...others.map((mentor) => ({
                        value: mentor.id,
                        label: [mentor.name, mentor.expertise.join(", ")].filter(Boolean).join(": "),
                      })),
                    ]}
                    required
                    requiredText={dict.common.required}
                  />
                </ApiForm>
              </Disclosure>
            ) : null}
            <Disclosure summary={isAdmin ? text.decline : text.withdraw}>
              <ApiForm
                action={`/api/requests/${id}/close`}
                failedText={dict.errors.notSaved}
                submitLabel={isAdmin ? text.decline : text.withdraw}
                variant="danger"
              >
                {isAdmin ? (
                  <TextAreaField
                    id="reason"
                    name="reason"
                    label={text.declineReason}
                    hint={text.declineHint}
                    maxLength={500}
                    required
                    requiredText={dict.common.required}
                  />
                ) : (
                  <input type="hidden" name="reason" value="" />
                )}
              </ApiForm>
            </Disclosure>
          </div>
        </section>
      ) : null}
    </AppShell>
  );
}
