import { AppShell } from "@/components/app/AppShell";
import { StartupList } from "@/components/app/StartupList";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { EmptyState } from "@/components/ui/EmptyState";
import { requirePage } from "@/features/auth/guard";
import { plannedByStartup } from "@/features/reports/counts";
import { listStartups, nextSessionByStartup } from "@/features/startups/repo";
import { count } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatIstSoon, istDay } from "@/lib/format";

export default async function StartupsPage() {
  const page = await requirePage();
  const { dict, user } = page;
  const month = istDay().slice(0, 7);
  const rows = await withUserDb(user.id, async (client) => {
    const startups = await listStartups(client);
    const planned = await plannedByStartup(client, month);
    const next = await nextSessionByStartup(client);
    return startups.map((startup) => {
      const at = next.get(startup.id);
      return {
        ...startup,
        sessionsThisMonth: planned.get(startup.id) ?? 0,
        nextSession: at ? formatIstSoon(at, dict.brand.dateLocale) : null,
      };
    });
  });

  const actions =
    user.role === "admin" ? (
      <div className="row-wrap">
        <ButtonLink href="/startups/new">{dict.startups.add}</ButtonLink>
        <ButtonLink href="/cohorts" variant="ghost">
          {dict.startups.cohorts}
        </ButtonLink>
      </div>
    ) : null;

  return (
    <AppShell
      page={page}
      title={dict.startups.title}
      lead={
        rows.length > 0 ? (
          <>
            <span>{count(rows.length, dict.startups.leadAll)}</span>{" "}
            <span>{count(rows.filter((row) => row.nextSession).length, dict.startups.leadPlanned)}</span>
          </>
        ) : null
      }
    >
      {rows.length > 0 ? (
        <StartupList
          userId={user.id}
          about={dict.panels.startupList}
          month={month}
          rows={rows}
          labels={dict.startups}
          values={{ stage: dict.values.stage, vertical: dict.values.vertical }}
          allLabel={dict.page.all}
          actions={actions}
        />
      ) : (
        <EmptyState title={dict.startups.emptyTitle} body={dict.startups.emptyBody} action={actions} />
      )}
    </AppShell>
  );
}
