import { Fragment } from "react";
import { notFound } from "next/navigation";
import { ActionList } from "@/components/app/ActionList";
import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { NoteEditor } from "@/components/app/NoteEditor";
import { DetailFields, TitleField, WhenFields } from "@/components/app/SessionFields";
import { OutcomeTag } from "@/components/app/SessionTable";
import { AppLink } from "@/components/ui/AppLink";
import { Disclosure } from "@/components/ui/Disclosure";
import { TextAreaField } from "@/components/ui/Field";
import { Message } from "@/components/ui/Message";
import { SelectField } from "@/components/ui/SelectField";
import styles from "@/components/ui/ui.module.css";
import { requirePage, STAFF } from "@/features/auth/guard";
import { getSession, listActions, listMoves, listParticipants, listUnfinished, recorded } from "@/features/sessions/repo";
import { speechFor } from "@/features/speech/repo";
import { fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatIstDateTime, istClock, istDay } from "@/lib/format";

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = await requirePage({ sessionId: id });
  const { dict, user } = page;
  const data = await withUserDb(user.id, async (client) => {
    const session = await getSession(client, id);
    if (!session) return null;
    return {
      session,
      people: await listParticipants(client, session.assignmentId),
      speech: await speechFor(client, user.id),
      actions: await listActions(client, id),
      unfinished: await listUnfinished(client, id),
      moves: await listMoves(client, id),
    };
  });
  if (!data) notFound();
  const { session, people, actions, unfinished, moves } = data;

  const text = dict.sessions;
  const isStaff = STAFF.includes(user.role);
  const isPlanned = session.outcome === "to_come" || session.outcome === "needs_update";
  const canWrite = user.role !== "founder" && session.outcome !== "cancelled";
  const mentorName = session.mentorName ?? dict.page.formerMentor;
  const isWebLink = /^https?:\/\//i.test(session.place);
  const form = { failedText: dict.errors.notSaved, variant: "secondary" as const };

  return (
    <AppShell page={page} title={session.title} active="sessions" returnTo={`/sessions/${id}`} canSend={canWrite}>
      <div className="stack-12">
        <h1 className={styles.userText}>{session.title}</h1>
        <div className="row-wrap">
          <OutcomeTag outcome={session.outcome} dict={dict} />
          <p>
            {formatIstDateTime(session.startsAt, dict.brand.dateLocale)}, {fill(text.lengthValue, { n: session.durationMinutes })}
          </p>
        </div>
        <p className={styles.userText}>
          <AppLink href={`/startups/${session.startupId}`}>{session.startupName}</AppLink>, {mentorName}
        </p>
        <p className={styles.userText}>
          {dict.values.mode[session.mode]}:{" "}
          {isWebLink ? (
            <a href={session.place} target="_blank" rel="noreferrer">
              {text.joinLink}
            </a>
          ) : (
            session.place
          )}
        </p>
        {session.cancelReason ? (
          <Message>{fill(text.cancelledFor, { reason: session.cancelReason })}</Message>
        ) : null}
        {session.suggestedStartsAt ? (
          <Message tone="warning" title={text.timeSuggested}>
            <div className="stack-12">
              <p>
                {fill(text.suggestion, { name: mentorName, when: formatIstDateTime(session.suggestedStartsAt, dict.brand.dateLocale) })}
              </p>
              {isStaff ? (
                <ApiForm
                  action={`/api/sessions/${id}/move`}
                  values={{
                    date: istDay(session.suggestedStartsAt),
                    time: istClock(session.suggestedStartsAt),
                    reason: text.suggestionReason,
                  }}
                  submitLabel={text.suggestionConfirm}
                  confirmLabel={text.moveAnyway}
                  {...form}
                  failedText={dict.errors.noAnswer}
                />
              ) : null}
            </div>
          </Message>
        ) : null}
        {user.role === "mentor" && session.outcome === "needs_update" ? (
          <p>
            <AppLink href={`/sessions/${id}/wrap-up`}>{dict.room.wrapUp}</AppLink>
          </p>
        ) : null}
      </div>

      <div className={styles.split}>
        {/* First in the page, so on a phone last time's actions come before the notes. */}
        <div className={`stack-32 ${styles.splitSide}`}>
          <section className="stack-8" aria-labelledby="last-heading">
            <h2 id="last-heading" className={styles.sideHeading}>
              {dict.room.lastTime}
            </h2>
            {unfinished.length > 0 ? (
              <ActionList actions={unfinished} people={people} user={user} dict={dict} />
            ) : (
              <p className="muted-text">{dict.room.lastTimeEmpty}</p>
            )}
          </section>
          <section className="stack-8" aria-labelledby="plan-heading">
            <h2 id="plan-heading" className={styles.sideHeading}>
              {text.plan}
            </h2>
            <p className={session.plan ? styles.userText : "muted-text"}>{session.plan || text.planEmpty}</p>
          </section>
          {moves.length > 0 ? (
            <section className="stack-8" aria-labelledby="moves-heading">
              <h2 id="moves-heading" className={styles.sideHeading}>
                {text.history}
              </h2>
              <ul className={styles.plainList}>
                {moves.map((move) => (
                  <li key={move.id} className={styles.userText}>
                    {fill(text.moved, {
                      from: formatIstDateTime(move.from, dict.brand.dateLocale),
                      to: formatIstDateTime(move.to, dict.brand.dateLocale),
                      reason: move.reason,
                    })}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <div className={`stack-32 ${styles.splitMain}`}>
          {actions.length > 0 || session.note.nothing ? (
            <section className="stack-8" aria-labelledby="actions-heading">
              <h2 id="actions-heading">{dict.room.actions}</h2>
              {actions.length > 0 ? (
                <ActionList actions={actions} people={people} user={user} dict={dict} />
              ) : (
                <p>{dict.room.actionsNone}</p>
              )}
            </section>
          ) : null}
          {canWrite ? (
            <NoteEditor
              userId={user.id}
              sessionId={id}
              startsAt={session.startsAt.toISOString()}
              saved={{ body: session.note.body, version: session.note.version }}
              hasActions={actions.length > 0}
              alreadyShared={session.outcome === "held" && (actions.length > 0 || session.note.nothing)}
              outcome={recorded(session.outcome)}
              people={people}
              speech={data.speech}
              dict={{ room: dict.room, errors: dict.errors, page: dict.page, common: dict.common, speech: dict.speech, brand: dict.brand }}
            />
          ) : (
            <section className="stack-8" aria-labelledby="notes-heading">
              <h2 id="notes-heading">{dict.room.notes}</h2>
              <p className={session.note.body ? styles.userText : "muted-text"}>
                {session.note.body || dict.room.notesEmpty}
              </p>
            </section>
          )}

          {isStaff && session.outcome !== "cancelled" ? (
            <div>
              <Disclosure summary={text.details}>
                <ApiForm
                  action={`/api/sessions/${id}/details`}
                  submitLabel={dict.page.saveChanges}
                  confirmLabel={dict.page.saveChanges}
                  {...form}
                >
                  {/* The key brings in what someone else saved meanwhile. Without it the old values would be saved over it. */}
                  <Fragment key={[session.title, session.durationMinutes, session.mode, session.place, session.plan].join("|")}>
                    <TitleField dict={dict} session={session} />
                    <DetailFields dict={dict} session={session} />
                  </Fragment>
                </ApiForm>
              </Disclosure>
              {isPlanned ? (
                <>
                  <Disclosure summary={text.move}>
                    <ApiForm
                      action={`/api/sessions/${id}/move`}
                      submitLabel={text.moveButton}
                      confirmLabel={text.moveAnyway}
                      {...form}
                    >
                      <WhenFields key={session.startsAt.toISOString()} dict={dict} startsAt={session.startsAt} />
                      <TextAreaField
                        id="move-reason"
                        name="reason"
                        label={text.moveReason}
                        maxLength={500}
                        required
                        requiredText={dict.common.required}
                      />
                    </ApiForm>
                  </Disclosure>
                  <Disclosure summary={text.cancel}>
                    <p>{text.cancelIntro}</p>
                    <ApiForm
                      action={`/api/sessions/${id}/cancel`}
                      submitLabel={text.cancelButton}
                      failedText={dict.errors.notSaved}
                      variant="danger"
                    >
                      <TextAreaField
                        id="cancel-reason"
                        name="reason"
                        label={text.cancelReason}
                        maxLength={500}
                        required
                        requiredText={dict.common.required}
                      />
                    </ApiForm>
                  </Disclosure>
                </>
              ) : null}
              {session.outcome === "to_come" ? null : (
                <Disclosure summary={text.correct}>
                  <p className="muted-text">{text.correctIntro}</p>
                  <ApiForm action={`/api/sessions/${id}/outcome`} submitLabel={text.correctButton} {...form}>
                    <SelectField
                      key={session.outcome}
                      id="status"
                      name="status"
                      label={text.correctLabel}
                      options={[
                        { value: "held", label: dict.values.outcome.held },
                        { value: "missed", label: dict.values.outcome.missed },
                        { value: "planned", label: text.notHappenedYet },
                      ]}
                      defaultValue={session.outcome === "needs_update" ? "planned" : session.outcome}
                    />
                  </ApiForm>
                </Disclosure>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </AppShell>
  );
}
