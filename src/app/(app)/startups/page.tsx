import { AppShell } from "@/components/app/AppShell";
import { StartupList } from "@/components/app/StartupList";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { EmptyState } from "@/components/ui/EmptyState";
import { requirePage } from "@/features/auth/guard";
import { plannedByStartup } from "@/features/reports/counts";
import { listStartups, nextSessionByStartup } from "@/features/startups/repo";
import { withUserDb } from "@/lib/db";
import { formatIstDateTime, istDay } from "@/lib/format";

export default async function StartupsPage({ searchParams }: { searchParams: Promise<{ starred?: string }> }) {
  const starredOnly = (await searchParams).starred === "1";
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
        nextSession: at ? formatIstDateTime(at, dict.brand.dateLocale) : null,
      };
    });
  });

  return (
    <AppShell page={page} title={dict.startups.title}>
      <div className="title-row">
        <h1>{dict.startups.title}</h1>
        {user.role === "admin" ? (
          <div className="row-wrap">
            <ButtonLink href="/cohorts" variant="secondary">
              {dict.startups.cohorts}
            </ButtonLink>
            <ButtonLink href="/startups/new">{dict.startups.add}</ButtonLink>
          </div>
        ) : null}
      </div>
      {rows.length > 0 ? (
        <StartupList
          userId={user.id}
          starredOnly={starredOnly}
          starText={{ star: dict.journeys.star, only: dict.frame.starred }}
          month={month}
          rows={rows}
          labels={dict.startups}
          values={{ stage: dict.values.stage, vertical: dict.values.vertical }}
          allLabel={dict.page.all}
        />
      ) : (
        <EmptyState title={dict.startups.emptyTitle} body={dict.startups.emptyBody} />
      )}
    </AppShell>
  );
}
