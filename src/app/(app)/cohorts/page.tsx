import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { Disclosure } from "@/components/ui/Disclosure";
import { TextField } from "@/components/ui/Field";
import { Panel } from "@/components/ui/Panel";
import styles from "@/components/ui/ui.module.css";
import { requirePage } from "@/features/auth/guard";
import { listCohorts, type CohortRow } from "@/features/startups/repo";
import type { Dictionary } from "@/i18n/en";
import { withUserDb } from "@/lib/db";
import { formatIstDate } from "@/lib/format";
import { BackLink } from "@/components/ui/BackLink";

function CohortForm({ dict, cohort }: { dict: Dictionary; cohort: CohortRow | null }) {
  const id = cohort?.id ?? "new";
  const field = { required: true, requiredText: dict.common.required };
  return (
    <ApiForm
      action="/api/cohorts"
      submitLabel={cohort ? dict.page.saveChanges : dict.startups.addCohort}
      variant={cohort ? "secondary" : "primary"}
      failedText={dict.errors.notSaved}
      reset={!cohort}
      {...(cohort ? { values: { id: cohort.id } } : {})}
    >
      <TextField id={`name-${id}`} name="name" label={dict.startups.cohortName} maxLength={80} defaultValue={cohort?.name} {...field} />
      <div className={styles.formGrid}>
        <TextField
          id={`startsOn-${id}`}
          name="startsOn"
          type="date"
          label={dict.startups.startsOn}
          defaultValue={cohort?.startsOn}
          {...field}
        />
        <TextField id={`endsOn-${id}`} name="endsOn" type="date" label={dict.startups.endsOn} defaultValue={cohort?.endsOn} {...field} />
      </div>
    </ApiForm>
  );
}

export default async function CohortsPage() {
  const page = await requirePage({ roles: ["admin"] });
  const { dict, user } = page;
  const cohorts = await withUserDb(user.id, listCohorts);

  return (
    <AppShell page={page} title={dict.startups.cohorts}>
      <div className="title-row">
        <BackLink href="/startups">{dict.nav.startups}</BackLink>
        <h1>{dict.startups.cohorts}</h1>
      </div>
      <div className="pair">
        <Panel id="add" title={dict.startups.addCohort} about={dict.panels.addCohort}>
          <CohortForm dict={dict} cohort={null} />
        </Panel>
        {cohorts.length > 0 ? (
          <Panel id="cohorts" title={dict.startups.cohortsCaption} about={dict.panels.cohorts}>
            <div>
              {cohorts.map((cohort) => (
                <Disclosure
                  key={cohort.id}
                  summary={`${cohort.name}: ${formatIstDate(cohort.startsOn, dict.brand.dateLocale)} - ${formatIstDate(cohort.endsOn, dict.brand.dateLocale)}`}
                >
                  <CohortForm dict={dict} cohort={cohort} />
                </Disclosure>
              ))}
            </div>
          </Panel>
        ) : null}
      </div>
    </AppShell>
  );
}
