import type { PoolClient } from "pg";
import type { PRODUCT_STATUSES, STAGES, STARTUP_STATUSES, VERTICALS } from "@/features/startups/schemas";
import { queryOne } from "@/lib/db";

export type Stage = (typeof STAGES)[number];
export type Vertical = (typeof VERTICALS)[number];

export interface StartupRow {
  id: string;
  name: string;
  synopsis: string;
  cohortId: string;
  cohortName: string;
  stage: Stage;
  vertical: Vertical;
  productStatus: (typeof PRODUCT_STATUSES)[number];
  status: (typeof STARTUP_STATUSES)[number];
  managerId: string | null;
  managerName: string | null;
}

const STARTUPS = `SELECT s.id, s.name, s.synopsis, s.cohort_id AS "cohortId", c.name AS "cohortName", s.stage, s.vertical,
  s.product_status AS "productStatus", s.status, s.portfolio_manager_id AS "managerId", p.full_name AS "managerName"
  FROM startups s JOIN cohorts c ON c.id = s.cohort_id LEFT JOIN profiles p ON p.id = s.portfolio_manager_id`;

export async function listStartups(client: PoolClient): Promise<StartupRow[]> {
  return (await client.query<StartupRow>(`${STARTUPS} ORDER BY lower(s.name), s.id`)).rows;
}

export function getStartup(client: PoolClient, id: string): Promise<StartupRow | null> {
  return queryOne<StartupRow>(client, `${STARTUPS} WHERE s.id = $1`, [id]);
}

export async function nextSessionByStartup(client: PoolClient): Promise<Map<string, Date>> {
  const result = await client.query<{ id: string; at: Date }>(
    `SELECT startup_id AS id, min(starts_at) AS at FROM session_facts WHERE outcome = 'to_come' GROUP BY 1`
  );
  return new Map(result.rows.map((row) => [row.id, row.at]));
}

export interface CohortRow {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
}

export async function listCohorts(client: PoolClient): Promise<CohortRow[]> {
  const result = await client.query<CohortRow>(
    `SELECT id, name, starts_on::text AS "startsOn", ends_on::text AS "endsOn" FROM cohorts ORDER BY starts_on DESC, name`
  );
  return result.rows;
}

export interface PersonOption {
  id: string;
  name: string;
}

export async function listManagers(client: PoolClient): Promise<PersonOption[]> {
  const result = await client.query<PersonOption>(
    `SELECT id, full_name AS name FROM profiles WHERE role = 'portfolio_manager' AND status = 'active' ORDER BY full_name`
  );
  return result.rows;
}

export async function listFounders(client: PoolClient, startupId: string): Promise<PersonOption[]> {
  const result = await client.query<PersonOption>(
    `SELECT p.id, p.full_name AS name FROM startup_members sm JOIN profiles p ON p.id = sm.founder_id
     WHERE sm.startup_id = $1 AND p.status = 'active' ORDER BY p.full_name`,
    [startupId]
  );
  return result.rows;
}

export interface FiguresRow {
  year: string;
  revenue: string;
  funding: string;
}

export async function listFigures(client: PoolClient, startupId: string): Promise<FiguresRow[]> {
  const result = await client.query<FiguresRow>(
    `SELECT financial_year AS year, annual_revenue_inr::text AS revenue, external_funding_to_date_inr::text AS funding
     FROM startup_finances WHERE startup_id = $1 ORDER BY financial_year DESC`,
    [startupId]
  );
  return result.rows;
}

export type TimelineEntry =
  | {
      kind: "session";
      id: string;
      at: Date;
      title: string;
      outcome: "held" | "missed" | "needs_update" | "cancelled";
      note: string | null;
      cancelReason: string | null;
    }
  | { kind: "stage"; id: string; at: Date; fromStage: Stage | null; toStage: Stage; byName: string | null };

/** Newest first. Sessions still to come are shown under "What happens next" instead. */
export async function listTimeline(
  client: PoolClient,
  startupId: string,
  show: "all" | "sessions" | "stages"
): Promise<TimelineEntry[]> {
  const sessions =
    show === "stages"
      ? []
      : (
          await client.query<TimelineEntry>(
            `SELECT 'session' AS kind, f.id, f.starts_at AS at, f.title, f.outcome,
                    NULLIF(left(regexp_replace(trim(n.body), '\\s+', ' ', 'g'), 160), '') AS note,
                    s.cancel_reason AS "cancelReason"
             FROM session_facts f JOIN sessions s ON s.id = f.id
             LEFT JOIN session_notes n ON n.session_id = f.id
             WHERE f.startup_id = $1 AND f.outcome <> 'to_come'`,
            [startupId]
          )
        ).rows;
  const stages =
    show === "sessions"
      ? []
      : (
          await client.query<TimelineEntry>(
            `SELECT 'stage' AS kind, h.id, h.changed_at AS at, h.from_stage AS "fromStage", h.to_stage AS "toStage",
                    p.full_name AS "byName"
             FROM startup_stage_history h LEFT JOIN profiles p ON p.id = h.changed_by WHERE h.startup_id = $1`,
            [startupId]
          )
        ).rows;
  return [...sessions, ...stages].sort((a, b) => b.at.getTime() - a.at.getTime());
}
