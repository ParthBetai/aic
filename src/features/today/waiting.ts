import type { PoolClient } from "pg";
import type { SessionUser } from "@/features/auth/types";
import { listDataRequests } from "@/features/privacy/repo";
import { listInvitations, listRequests } from "@/features/requests/repo";
import { buildToday, type TodayItem } from "@/features/today/items";
import { listLateSessions, listOwnActions, listStartupSummaries, listSuggestedTimes } from "@/features/today/repo";
import type { Dictionary } from "@/i18n/en";
import { queryOne } from "@/lib/db";
import { istDay } from "@/lib/format";
import type { WaitingCounts } from "@/lib/waiting";

/** Everything the Today page decides on. The red dots count the same list, so the two always agree. */
export async function loadToday(client: PoolClient, month: string) {
  return {
    late: await listLateSessions(client),
    suggested: await listSuggestedTimes(client),
    startups: await listStartupSummaries(client, month),
    requests: await listRequests(client),
    dataRequests: await listDataRequests(client),
  };
}

export function countDecisions(decisions: ReadonlyArray<TodayItem>): WaitingCounts {
  const kind = (start: string) => decisions.filter((item) => item.id.startsWith(start)).length;
  return { all: decisions.length, requests: kind("request-"), late: kind("late-") };
}

export async function countWaiting(client: PoolClient, user: SessionUser, dict: Dictionary): Promise<WaitingCounts> {
  const today = istDay();
  if (user.role === "founder") {
    const actions = await listOwnActions(client);
    return { all: actions.length, requests: 0, late: actions.filter((action) => action.dueOn < today).length };
  }
  if (user.role === "mentor") {
    const requests = (await listInvitations(client)).length;
    const late = (await queryOne<{ n: number }>(client, "SELECT count(*)::int AS n FROM session_facts WHERE needs_wrap_up", []))?.n ?? 0;
    return { all: late + requests, requests, late };
  }
  return countDecisions(buildToday(await loadToday(client, today.slice(0, 7)), user.role === "admin", dict).decisions);
}
