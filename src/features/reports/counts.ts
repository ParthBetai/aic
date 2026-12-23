import type { PoolClient } from "pg";

/** What each number means. The dashboard, its splits, its lists and the startups list all read this. */
export const MEASURES = {
  planned: "outcome <> 'cancelled'",
  held: "outcome = 'held'",
  missed: "outcome = 'missed'",
  to_come: "outcome = 'to_come'",
  needs_update: "outcome = 'needs_update'",
  notes_overdue: "notes_overdue",
} as const;
export type Measure = keyof typeof MEASURES;
export const MEASURE_KEYS = Object.keys(MEASURES) as Measure[];

export const SPLIT_KEYS = ["cohort", "stage", "vertical"] as const;
export type Split = (typeof SPLIT_KEYS)[number];

const FILTERS = { cohort: "cohort_id", stage: "stage", vertical: "vertical", startup: "startup_id" } as const;
export type ReportFilter = keyof typeof FILTERS;

const countColumns = MEASURE_KEYS.map((key) => `(count(*) FILTER (WHERE ${MEASURES[key]}))::int AS ${key}`).join(", ");

export interface CountRow extends Record<Measure, number> {
  id: string;
  label: string;
}
export type MonthCounts = Record<Split | "total", CountRow[]>;

/** One statement, so a change made while it runs cannot leave a split that disagrees with the total. */
export async function countMonth(client: PoolClient, month: string): Promise<MonthCounts> {
  const { rows } = await client.query<CountRow & { split: Split | "total" }>(
    `SELECT CASE WHEN GROUPING(cohort_id) = 0 THEN 'cohort' WHEN GROUPING(stage) = 0 THEN 'stage'
                 WHEN GROUPING(vertical) = 0 THEN 'vertical' ELSE 'total' END AS split,
            COALESCE(cohort_id::text, stage, vertical, 'total') AS id,
            COALESCE(cohort_name, stage, vertical, 'total') AS label, ${countColumns}
     FROM session_facts WHERE month = $1
     GROUP BY GROUPING SETS ((), (cohort_id, cohort_name), (stage), (vertical)) ORDER BY label`,
    [month]
  );
  const of = (split: Split | "total") => rows.filter((row) => row.split === split);
  return { total: of("total"), cohort: of("cohort"), stage: of("stage"), vertical: of("vertical") };
}

export async function plannedByStartup(client: PoolClient, month: string): Promise<Map<string, number>> {
  const result = await client.query<{ id: string; n: number }>(
    `SELECT startup_id AS id, count(*)::int AS n FROM session_facts
     WHERE month = $1 AND ${MEASURES.planned} GROUP BY 1`,
    [month]
  );
  return new Map(result.rows.map((row) => [row.id, row.n]));
}

/** The condition behind one number, for listSessions. */
export function whereFor(
  month: string,
  measure: Measure,
  filter: { by: ReportFilter; value: string } | null
): { where: string; params: string[] } {
  const where = `month = $1 AND ${MEASURES[measure]}`;
  return filter
    ? { where: `${where} AND ${FILTERS[filter.by]}::text = $2`, params: [month, filter.value] }
    : { where, params: [month] };
}

export const isMonth = (value: string | undefined): value is string => /^20\d{2}-(0[1-9]|1[0-2])$/.test(value ?? "");
export const isMeasure = (value: string | undefined): value is Measure => value !== undefined && Object.hasOwn(MEASURES, value);
export const isFilter = (value: string | undefined): value is ReportFilter => value !== undefined && Object.hasOwn(FILTERS, value);

export function shiftMonth(month: string, by: number): string {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + by);
  return date.toISOString().slice(0, 7);
}
