import { notFound } from "next/navigation";
import { AppShell } from "@/components/app/AppShell";
import { SessionTable } from "@/components/app/SessionTable";
import { AppLink } from "@/components/ui/AppLink";
import styles from "@/components/ui/ui.module.css";
import { requirePage } from "@/features/auth/guard";
import { isFilter, isMeasure, isMonth, whereFor } from "@/features/reports/counts";
import { listSessions } from "@/features/sessions/repo";
import { listCohorts, listStartups, type Stage, type Vertical } from "@/features/startups/repo";
import { fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatMonth } from "@/lib/format";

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
  const fromStartups = filter?.by === "startup";
  const query = new URLSearchParams({ month, count, ...(filter ?? {}) });
  return (
    <AppShell
      page={page}
      title={fill(text.listTitle, { count: text[count], scope })}
      active={fromStartups ? "startups" : "reports"}
      returnTo={`/reports/list?${query.toString()}`}
    >
      <div className="stack-12">
        <h1 className={styles.userText}>{fill(text.listTitle, { count: text[count], scope })}</h1>
        <p>
          <AppLink href={fromStartups ? "/startups" : `/reports?month=${month}`}>{text.back}</AppLink>
        </p>
      </div>
      {rows.length > 0 ? (
        <SessionTable
          id="report-list"
          caption={fill(text.listCaption, { n: rows.length, month: formatMonth(month, dict.brand.dateLocale) })}
          rows={rows}
          dict={dict}
        />
      ) : (
        <p>{fill(text.listCaption, { n: 0, month: formatMonth(month, dict.brand.dateLocale) })}</p>
      )}
    </AppShell>
  );
}
