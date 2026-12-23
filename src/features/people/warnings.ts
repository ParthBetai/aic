import type { CurrentWork } from "@/features/people/repo";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";

/** One sentence for each thing that stops. */
export function workWarnings(work: CurrentWork, dict: Dictionary): string[] {
  const text = dict.people;
  return [
    work.mentoring > 0 ? fill(text.warnMentoring, { n: work.mentoring }) : "",
    work.sessions > 0 ? fill(text.warnSessions, { n: work.sessions }) : "",
    work.startups > 0 ? fill(text.warnStartups, { n: work.startups }) : "",
    work.memberships > 0 ? fill(text.warnMemberships, { n: work.memberships }) : "",
  ].filter(Boolean);
}
