import { notFound } from "next/navigation";
import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { AvailabilityList } from "@/components/app/AvailabilityList";
import { AddTimeForm, ProfileForm } from "@/components/app/MentorForms";
import { AppLink } from "@/components/ui/AppLink";
import { Disclosure } from "@/components/ui/Disclosure";
import { TextAreaField, TextField } from "@/components/ui/Field";
import { Initials } from "@/components/ui/Initials";
import { Panel } from "@/components/ui/Panel";
import styles from "@/components/ui/ui.module.css";
import { isUuid, requirePage, STAFF } from "@/features/auth/guard";
import { getMentor, listAssignments, listAvailability } from "@/features/mentoring/repo";
import type { Vertical } from "@/features/startups/repo";
import { count, fill } from "@/i18n/fill";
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
  const mayEdit = user.role === "admin" && mentor.active;
  const required = { required: true, requiredText: dict.common.required };

  return (
    <AppShell page={page} title={dict.mentors.title} heading={mentor.name} lead={mentor.headline} back={{ href: "/mentors", label: dict.nav.mentors }}>
      <Panel id="facts" title={dict.panels.factsTitle} about={dict.panels.mentorFacts} hideTitle>
        <dl className="strip">
          <div>
            <dt>{text.expertise}</dt>
            <dd>{mentor.expertise.join(", ") || dict.common.missingValue}</dd>
          </div>
          <div>
            <dt>{text.verticals}</dt>
            <dd>{mentor.verticals.map((vertical) => dict.values.vertical[vertical as Vertical]).join(", ") || dict.common.missingValue}</dd>
          </div>
          {user.role === "admin" ? (
            <div>
              <dt>{text.load}</dt>
              <dd>{count(mentor.anchorLoad, text.loadValue)}</dd>
            </div>
          ) : null}
        </dl>
        {mayEdit ? (
          <Disclosure summary={text.editProfile}>
            <ProfileForm mentor={mentor} dict={dict} forMentor={id} />
          </Disclosure>
        ) : null}
      </Panel>

      <div className="pair">
        <Panel id="assignments" title={text.assignments} about={dict.panels.mentorStartups}>
          {assignments.length > 0 ? (
            <ul className="plain-list">
              {assignments.map((assignment) => (
                <li key={assignment.id} className="person">
                  <Initials name={assignment.startupName} kind="startup" />
                  <div>
                    <p>
                      <AppLink href={`/startups/${assignment.startupId}`}>{assignment.startupName}</AppLink>
                    </p>
                    <p className="muted-text">
                      {dict.values.kind[assignment.kind]}
                      {dict.brand.stop}{" "}
                      {fill(assignment.live ? text.until : text.ended, { date: formatIstDate(assignment.endsOn, dict.brand.dateLocale) })}
                    </p>
                    {assignment.live && user.role === "admin" ? (
                      <div>
                        <Disclosure summary={fill(text.changeDates, { startup: assignment.startupName })}>
                          <ApiForm
                            action={`/api/assignments/${assignment.id}/dates`}
                            submitLabel={dict.page.saveChanges}
                            confirmLabel={dict.people.changeRoleAnyway}
                            about={assignment.startupName}
                            failedText={dict.errors.notSaved}
                          >
                            <div className={styles.formGrid}>
                              <TextField
                                id={`starts-${assignment.id}`}
                                name="startsOn"
                                type="date"
                                label={text.startsOn}
                                defaultValue={assignment.startsOn}
                                {...required}
                              />
                              <TextField
                                id={`ends-${assignment.id}`}
                                name="endsOn"
                                type="date"
                                label={dict.startups.endsOn}
                                defaultValue={assignment.endsOn}
                                {...required}
                              />
                            </div>
                            {assignment.kind === "anchor" ? (
                              <TextAreaField
                                id={`reason-${assignment.id}`}
                                name="overrideReason"
                                label={text.reason}
                                hint={text.reasonHint}
                                maxLength={500}
                                defaultValue={assignment.reason ?? ""}
                              />
                            ) : null}
                          </ApiForm>
                        </Disclosure>
                        <Disclosure summary={fill(text.endTitle, { startup: assignment.startupName })}>
                          <p>{text.endIntro}</p>
                          <ApiForm
                            action={`/api/assignments/${assignment.id}/end`}
                            submitLabel={text.end}
                            confirmLabel={text.endAnyway}
                            about={assignment.startupName}
                            failedText={dict.errors.notSaved}
                            variant="danger"
                          />
                        </Disclosure>
                      </div>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted-text">{text.assignmentsEmpty}</p>
          )}
        </Panel>

        <Panel id="times" title={text.timesCaption} about={dict.panels.freeTimes}>
          <AvailabilityList slots={slots} dict={dict} editable={mayEdit} />
          {mayEdit ? (
            <Disclosure summary={text.addTime}>
              <AddTimeForm dict={dict} forMentor={id} />
            </Disclosure>
          ) : null}
        </Panel>
      </div>
    </AppShell>
  );
}
