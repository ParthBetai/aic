import type { PoolClient } from "pg";
import type { SessionUser } from "@/features/auth/types";

export interface ReportNote {
  scope: string;
  body: string;
  author: string;
  updatedAt: Date;
}

/** An admin writes for all of AIC, a portfolio manager for their own startups. */
export const noteScope = (user: Pick<SessionUser, "id" | "role">) => (user.role === "admin" ? "global" : `pm:${user.id}`);

/** AIC's own note first, then one for each portfolio manager this person may read. */
export async function listReportNotes(client: PoolClient, month: string): Promise<ReportNote[]> {
  const { rows } = await client.query<ReportNote>(
    `SELECT n.scope, n.body, p.full_name AS author, n.updated_at AS "updatedAt"
     FROM report_notes n JOIN profiles p ON p.id = n.author_id
     WHERE n.month = ($1 || '-01')::date AND n.body <> '' ORDER BY n.scope <> 'global', p.full_name`,
    [month]
  );
  return rows;
}
