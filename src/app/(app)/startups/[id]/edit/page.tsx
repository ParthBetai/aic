import { notFound } from "next/navigation";
import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { StartupFields } from "@/components/app/StartupFields";
import styles from "@/components/ui/ui.module.css";
import { isUuid, requirePage } from "@/features/auth/guard";
import { getStartup, listCohorts, listManagers } from "@/features/startups/repo";
import { fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { Panel } from "@/components/ui/Panel";
import { BackLink } from "@/components/ui/BackLink";

export default async function EditStartupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = await requirePage({ roles: ["admin", "portfolio_manager", "founder"] });
  const { dict, user } = page;
  if (!isUuid(id)) notFound();
  const { startup, cohorts, managers } = await withUserDb(user.id, async (client) => ({
    startup: await getStartup(client, id),
    cohorts: await listCohorts(client),
    managers: await listManagers(client),
  }));
  if (!startup) notFound();

  return (
    <AppShell page={page} title={fill(dict.startups.editTitle, { name: startup.name })}>
      <div className="title-row">
        <BackLink href={`/startups/${id}`}>{startup.name}</BackLink>
        <h1 className={styles.userText}>{fill(dict.startups.editTitle, { name: startup.name })}</h1>
      </div>
      <Panel id="edit" title={dict.panels.startupFormTitle} about={dict.panels.startupForm} hideTitle>
        <ApiForm action={`/api/startups/${id}`} submitLabel={dict.page.saveChanges} failedText={dict.errors.notSaved} changedOnly>
          <StartupFields role={user.role} dict={dict} startup={startup} cohorts={cohorts} managers={managers} />
        </ApiForm>
      </Panel>
    </AppShell>
  );
}
