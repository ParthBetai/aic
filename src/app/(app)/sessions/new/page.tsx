import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { DetailFields, TitleField, WhenFields } from "@/components/app/SessionFields";
import { EmptyState } from "@/components/ui/EmptyState";
import { SelectField } from "@/components/ui/SelectField";
import styles from "@/components/ui/ui.module.css";
import { requirePage, STAFF } from "@/features/auth/guard";
import { listLiveAssignments } from "@/features/sessions/repo";
import { withUserDb } from "@/lib/db";

export default async function NewSessionPage({ searchParams }: { searchParams: Promise<{ startup?: string }> }) {
  const page = await requirePage({ roles: STAFF });
  const { dict, user } = page;
  const { startup } = await searchParams;
  const assignments = await withUserDb(user.id, listLiveAssignments);
  // Coming from one startup, never offer the mentors of another.
  const choices = startup ? assignments.filter((assignment) => assignment.startupId === startup) : assignments;
  const text = dict.sessions;

  return (
    <AppShell page={page} title={text.schedule} active="mentoring" returnTo={startup ? `/sessions/new?startup=${startup}` : "/sessions/new"}>
      <h1>{text.schedule}</h1>
      <div className={styles.narrow}>
        {choices.length > 0 ? (
          <ApiForm
            action="/api/sessions"
            submitLabel={text.schedule}
            confirmLabel={text.scheduleAnyway}
            failedText={dict.errors.notSaved}
          >
            <SelectField
              id="assignmentId"
              name="assignmentId"
              label={text.who}
              options={[
                { value: "", label: dict.page.chooseOne },
                ...choices.map((assignment) => ({
                  value: assignment.id,
                  label: `${assignment.startupName}: ${assignment.mentorName} (${dict.values.kind[assignment.kind]})`,
                })),
              ]}
              defaultValue={choices.length === 1 ? choices[0]?.id : ""}
              required
              requiredText={dict.common.required}
            />
            <TitleField dict={dict} session={null} />
            <WhenFields dict={dict} startsAt={null} />
            <DetailFields dict={dict} session={null} />
          </ApiForm>
        ) : (
          <EmptyState title={dict.today.noMentor} body={text.noAssignments} />
        )}
      </div>
    </AppShell>
  );
}
