import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { StartupFields } from "@/components/app/StartupFields";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { EmptyState } from "@/components/ui/EmptyState";
import { requirePage } from "@/features/auth/guard";
import { listCohorts, listManagers } from "@/features/startups/repo";
import { withUserDb } from "@/lib/db";
import { Panel } from "@/components/ui/Panel";
import { BackLink } from "@/components/ui/BackLink";

export default async function NewStartupPage() {
  const page = await requirePage({ roles: ["admin"] });
  const { dict, user } = page;
  const { cohorts, managers } = await withUserDb(user.id, async (client) => ({
    cohorts: await listCohorts(client),
    managers: await listManagers(client),
  }));

  return (
    <AppShell page={page} title={dict.startups.addTitle}>
      <div className="title-row">
        <BackLink href="/startups">{dict.nav.startups}</BackLink>
        <h1>{dict.startups.addTitle}</h1>
      </div>
      <Panel id="new" title={dict.panels.startupFormTitle} about={dict.panels.startupForm} hideTitle>
        {cohorts.length > 0 ? (
          <ApiForm action="/api/startups" submitLabel={dict.startups.add} failedText={dict.errors.notSaved}>
            <StartupFields role={user.role} dict={dict} startup={null} cohorts={cohorts} managers={managers} />
          </ApiForm>
        ) : (
          <EmptyState
            title={dict.startups.cohorts}
            body={dict.startups.noCohorts}
            action={<ButtonLink href="/cohorts">{dict.startups.addCohort}</ButtonLink>}
          />
        )}
      </Panel>
    </AppShell>
  );
}
