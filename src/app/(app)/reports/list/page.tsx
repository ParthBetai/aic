import { notFound } from "next/navigation";
import { AppShell } from "@/components/app/AppShell";
import { SessionTable } from "@/components/app/SessionTable";
import { requirePage, STAFF } from "@/features/auth/guard";
import { isFilter, isMeasure, isMonth, whereFor } from "@/features/reports/counts";
import { listSessions } from "@/features/sessions/repo";
import { listCohorts, listStartups, type Stage, type Vertical } from "@/features/startups/repo";
import { fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatMonth } from "@/lib/format";
import { Panel } from "@/components/ui/Panel";

interface Query {
  month?: string;
  count?: string;
  by?: string;
  value?: string;
}

export default async function ReportListPage({ searchParams }: { searchParams: Promise<Query> }) {
  const { month, count, by, value } = await searchParams;
  const page = await requirePage();
  const { dict, user } = page;
  if (!isMonth(month) || !isMeasure(count)) notFound();
  const filter = isFilter(by) && value ? { by, value } : null;

  const { rows, scope } = await withUserDb(user.id, async (client) => {
    const { where, params } = whereFor(month, count, filter);
    const nameOf = async () => {
      if (!filter) return dict.reports.total;
      if (filter.by === "stage") return dict.values.stage[filter.value as Stage];
      if (filter.by === "vertical") return dict.values.vertical[filter.value as Vertical];
      const named = filter.by === "cohort" ? await listCohorts(client) : await listStartups(client);
      return named.find((item) => item.id === filter.value)?.name;
    };
    return { rows: await listSessions(client, where, params, "ASC"), scope: await nameOf() };
  });
  if (!scope) notFound();

  const text = dict.reports;
  const caption = fill(text.listCaption, { n: rows.length, month: formatMonth(month, dict.brand.dateLocale) });
  // Back to where the number was: the reports are for AIC only.
  const back = filter?.by === "startup" ? "/startups" : STAFF.includes(user.role) ? `/reports?month=${month}` : "/journeys";
  return (
    <AppShell page={page} title={fill(text.listTitle, { count: text[count], scope })} lead={caption} back={{ href: back, label: text.back }}>
      {rows.length > 0 ? (
        <Panel id="list" title={dict.sessions.title} about={dict.panels.countList} hideTitle>
          <SessionTable id="report-list" caption={caption} captionHidden rows={rows} role={user.role} dict={dict} />
        </Panel>
      ) : null}
    </AppShell>
  );
}
