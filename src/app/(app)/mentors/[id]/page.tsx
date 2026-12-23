import { notFound } from "next/navigation";
import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { AvailabilityList } from "@/components/app/AvailabilityList";
import { AppLink } from "@/components/ui/AppLink";
import { Disclosure } from "@/components/ui/Disclosure";
import styles from "@/components/ui/ui.module.css";
import { isUuid, requirePage, STAFF } from "@/features/auth/guard";
import { getMentor, listAssignments, listAvailability } from "@/features/mentoring/repo";
import type { Vertical } from "@/features/startups/repo";
import { fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatIstDate } from "@/lib/format";

export default async function MentorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = await requirePage({ roles: STAFF });
  const { dict, user } = page;
  if (!isUuid(id)) notFound();
  const data = await withUserDb(user.id, async (client) => {
    const mentor = await getMentor(client, id);
    if (!mentor) return null;
    return {
      mentor,
      slots: await listAvailability(client, id),
      assignments: await listAssignments(client, { mentorId: id }),
    };
  });
  if (!data) notFound();
  const { mentor, slots, assignments } = data;
  const text = dict.mentors;

  return (
    <AppShell page={page} title={dict.mentors.title} active="mentoring" returnTo={`/mentors/${id}`}>
      <div className="stack-12">
        <h1 className={styles.userText}>{mentor.name}</h1>
        {mentor.headline ? <p className={styles.userText}>{mentor.headline}</p> : null}
        <dl className={`${styles.facts} ${styles.narrow}`}>
          <dt>{text.expertise}</dt>
          <dd>{mentor.expertise.join(", ") || dict.common.missingValue}</dd>
          <dt>{text.verticals}</dt>
          <dd>
            {mentor.verticals.map((vertical) => dict.values.vertical[vertical as Vertical]).join(", ") ||
              dict.common.missingValue}
          </dd>
          {user.role === "admin" ? (
            <>
              <dt>{text.load}</dt>
              <dd>{fill(text.loadValue, { n: mentor.anchorLoad })}</dd>
            </>
          ) : null}
        </dl>
      </div>

      <section className={`stack-12 ${styles.narrow}`} aria-labelledby="assignments-heading">
        <h2 id="assignments-heading">{text.assignments}</h2>
        {assignments.length > 0 ? (
          <ul className={styles.plainList}>
            {assignments.map((assignment) => (
              <li key={assignment.id} className="stack-4">
                <AppLink href={`/startups/${assignment.startupId}`}>{assignment.startupName}</AppLink>
                <p className="muted-text">
                  {dict.values.kind[assignment.kind]}. {assignment.live ? text.until : text.ended}{" "}
                  {formatIstDate(assignment.endsOn, dict.brand.dateLocale)}
                </p>
                {assignment.live && user.role === "admin" ? (
                  <Disclosure summary={fill(text.endTitle, { startup: assignment.startupName })}>
                    <p>{text.endIntro}</p>
                    <ApiForm
                      action={`/api/assignments/${assignment.id}/end`}
                      submitLabel={text.end}
                      confirmLabel={text.endAnyway}
                      failedText={dict.errors.notSaved}
                      variant="danger"
                    />
                  </Disclosure>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted-text">{text.assignmentsEmpty}</p>
        )}
      </section>

      <section className={`stack-12 ${styles.narrow}`} aria-labelledby="times-heading">
        <h2 id="times-heading">{text.timesCaption}</h2>
        <AvailabilityList slots={slots} dict={dict} editable={false} />
      </section>
    </AppShell>
  );
}
