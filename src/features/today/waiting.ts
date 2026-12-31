import type { PoolClient } from "pg";
import type { SessionUser } from "@/features/auth/types";
import { listDataRequests } from "@/features/privacy/repo";
import { listInvitations, listRequests } from "@/features/requests/repo";
import { buildToday } from "@/features/today/items";
import { listLateSessions, listOwnActions, listStartupSummaries, listSuggestedTimes } from "@/features/today/repo";
import type { Dictionary } from "@/i18n/en";
import { queryOne } from "@/lib/db";
import { istDay } from "@/lib/format";

/** Everything the Today page decides on. The number beside "Waiting for you" counts the same list, so the two always agree. */
export async function loadToday(client: PoolClient, month: string) {
  return {
    late: await listLateSessions(client),
    suggested: await listSuggestedTimes(client),
    startups: await listStartupSummaries(client, month),
    requests: await listRequests(client),
    dataRequests: await listDataRequests(client),
  };
}

/** How many things the first page of this person lists as theirs to do. */
export async function countWaiting(client: PoolClient, user: SessionUser, dict: Dictionary): Promise<number> {
  if (user.role === "founder") return (await listOwnActions(client)).length;
  if (user.role === "mentor") {
    const row = await queryOne<{ n: number }>(client, "SELECT count(*)::int AS n FROM session_facts WHERE needs_wrap_up", []);
    return (row?.n ?? 0) + (await listInvitations(client)).length;
  }
  return buildToday(await loadToday(client, istDay().slice(0, 7)), user.role === "admin", dict).decisions.length;
}
