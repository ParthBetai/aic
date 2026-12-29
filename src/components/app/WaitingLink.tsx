"use client";

import type { IconName } from "@/components/ui/Icon";
import { RoundLink } from "@/components/ui/Round";
import { fill } from "@/i18n/fill";
import { useWaiting, type WaitingCounts } from "@/lib/waiting";

export interface WaitingLinkProps {
  icon: IconName;
  href: string;
  label: string;
  count: keyof WaitingCounts;
  /** "{what}: {n}" */
  countText: string;
}

/** A red dot while something waits there. The name then carries the number. */
export function WaitingLink({ icon, href, label, count, countText }: WaitingLinkProps) {
  const n = useWaiting()[count];
  return <RoundLink icon={icon} href={href} label={n > 0 ? fill(countText, { what: label, n }) : label} dot={n > 0} />;
}

/** Leads to the search field on the Startups page. Someone already there gets the cursor in it at once. */
export function SearchLink({ label }: { label: string }) {
  return (
    <RoundLink
      icon="search"
      href="/startups#startup-search"
      label={label}
      onClick={() => document.getElementById("startup-search")?.focus()}
    />
  );
}
