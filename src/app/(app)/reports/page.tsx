import { AppShell } from "@/components/app/AppShell";
import { AppLink } from "@/components/ui/AppLink";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { requirePage, STAFF } from "@/features/auth/guard";
import {
  countMonth,
  isMonth,
  MEASURE_KEYS,
  shiftMonth,
  SPLIT_KEYS,
  type CountRow,
  type Split,
} from "@/features/reports/counts";
import type { Stage, Vertical } from "@/features/startups/repo";
import { fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatMonth, istDay } from "@/lib/format";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const page = await requirePage({ roles: STAFF });
  const { dict, user } = page;
  const asked = (await searchParams).month;
  const month = isMonth(asked) ? asked : istDay().slice(0, 7);
  const counts = await withUserDb(user.id, (client) => countMonth(client, month));
  const text = dict.reports;
  const monthName = formatMonth(month, dict.brand.dateLocale);

  const groupLabel = (split: Split | null, row: CountRow) =>
    split === "stage"
      ? dict.values.stage[row.label as Stage]
      : split === "vertical"
        ? dict.values.vertical[row.label as Vertical]
        : split === "cohort"
          ? row.label
          : text.total;
  const table = (split: Split | null, header: string, rows: ReadonlyArray<CountRow>) => {
    const columns: ReadonlyArray<TableColumn<CountRow>> = [
      { key: "group", header, isRowHeader: true, render: (row) => groupLabel(split, row) },
      ...MEASURE_KEYS.map((key) => ({
        key,
        header: text[key],
        numeric: true,
        render: (row: CountRow) => (
          <AppLink
            href={`/reports/list?month=${month}&count=${key}${split ? `&by=${split}&value=${encodeURIComponent(row.id)}` : ""}`}
            aria-label={`${text[key]}, ${groupLabel(split, row)}: ${row[key]}`}
          >
            {row[key]}
          </AppLink>
        ),
      })),
    ];
    return (
      <DataTable
        key={split ?? "total"}
        id={`counts-${split ?? "total"}`}
        caption={header}
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
      />
    );
  };
  const splitTitle: Record<Split, string> = {
    cohort: text.byCohort,
    stage: text.byStage,
    vertical: text.byVertical,
  };
  const isEmpty = counts.cohort.length === 0;

  return (
    <AppShell page={page} active="reports" returnTo={`/reports?month=${month}`}>
      <div className="stack-12">
        <h1>{fill(text.monthTitle, { month: monthName })}</h1>
        <nav aria-label={text.title} className="row-wrap">
          <AppLink href={`/reports?month=${shiftMonth(month, -1)}`}>{text.earlier}</AppLink>
          <AppLink href={`/reports?month=${shiftMonth(month, 1)}`}>{text.later}</AppLink>
        </nav>
        <p>{text.note}</p>
      </div>
      {isEmpty ? (
        <EmptyState title={fill(text.emptyTitle, { month: monthName })} body={text.emptyBody} />
      ) : (
        <>
          {table(null, text.total, counts.total)}
          {SPLIT_KEYS.map((split) => table(split, splitTitle[split], counts[split]))}
        </>
      )}
    </AppShell>
  );
}
