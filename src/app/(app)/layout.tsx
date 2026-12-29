import { cookies } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";
import { Rail } from "@/components/app/Rail";
import { SearchLink, WaitingLink } from "@/components/app/WaitingLink";
import { AppHeader } from "@/components/ui/AppHeader";
import type { IconName } from "@/components/ui/Icon";
import { Initials } from "@/components/ui/Initials";
import type { NavItem } from "@/components/ui/NavLinks";
import { STAFF } from "@/features/auth/guard";
import { getCurrentSessionUser } from "@/features/auth/service";
import type { UserRole } from "@/features/auth/types";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { resolveTheme, THEME_COOKIE } from "@/lib/theme";

function menuFor(role: UserRole, { nav }: Dictionary): NavItem[] {
  const journeys = { href: "/journeys", label: nav.journeys };
  const startups = { href: "/startups", label: nav.startups, also: ["/cohorts"] };
  const sessions = { href: "/sessions", label: nav.sessions };
  const home = { href: "/home", label: nav.home };
  const me = { href: "/me", label: nav.me, also: ["/my-data"] };
  if (role === "founder") return [home, journeys, sessions, { href: "/help", label: nav.help }, me];
  if (role === "mentor") return [home, journeys, startups, sessions, { href: "/my-time", label: nav.myTime }, me];
  return [
    { href: "/today", label: nav.today },
    journeys,
    startups,
    { href: "/mentors", label: nav.mentors, also: ["/requests"] },
    sessions,
    ...(role === "admin" ? [{ href: "/people", label: nav.people, also: ["/data-requests"] }] : []),
    { href: "/reports", label: nav.reports },
  ];
}

function buttonsFor(role: UserRole, dict: Dictionary): { icon: IconName; href: string; label: string }[] {
  const { frame, nav } = dict;
  const add = {
    admin: { href: "/sessions/new", label: frame.newSession },
    portfolio_manager: { href: "/sessions/new", label: frame.newSession },
    mentor: { href: "/my-time", label: frame.newTime },
    founder: { href: "/help", label: frame.newRequest },
  }[role];
  const isAdmin = role === "admin";
  return [
    { icon: "star", href: "/startups?starred=1", label: frame.starred },
    { icon: "plus", ...add },
    { icon: "device", href: "/me#devices-heading", label: frame.devices },
    isAdmin
      ? { icon: "data", href: "/data-requests", label: nav.dataRequests }
      : { icon: "data", href: "/my-data", label: dict.privacy.myData },
    { icon: "calendar", href: "/sessions", label: dict.home.allSessions },
    ...(isAdmin ? [{ icon: "send" as const, href: "/people#invite-heading", label: frame.invite }] : []),
  ];
}

/** Stays in place while the pages inside it change. Each page still checks for itself who is asking. */
export default async function AppLayout({ children }: { children: ReactNode }) {
  // When the database is away, the page inside says so in the reader's language. The frame must not fail first.
  const user = await getCurrentSessionUser(undefined, false).catch(() => null);
  if (!user || (user.mfaRequired && !user.mfaVerified)) return children;
  const jar = await cookies();
  const locale = resolveLocale(jar.get(LOCALE_COOKIE_NAME)?.value ?? user.language);
  const dict = getDictionary(locale);
  const isStaff = STAFF.includes(user.role);
  const countText = dict.frame.count;
  const requestsAt = isStaff
    ? "/sessions#requests-heading"
    : user.role === "mentor"
      ? "/home#invitations-heading"
      : "/help#requests-heading";
  // Where the number is counted from, so that it always leads to what it counts.
  const lateAt = isStaff ? "/today#decisions-heading" : user.role === "mentor" ? "/home#wrap-up-heading" : "/home#actions-heading";
  return (
    <div className="frame">
      <AppHeader
        locale={locale}
        navItems={menuFor(user.role, dict)}
        before={
          <>
            <SearchLink label={dict.frame.search} />
            <WaitingLink icon="mail" href={requestsAt} label={dict.requests.open} count="requests" countText={countText} />
            <WaitingLink icon="bell" href={isStaff ? "/today" : "/home"} label={dict.today.decisions} count="all" countText={countText} />
          </>
        }
        after={
          <Link href="/me" className="me">
            <Initials name={user.fullName} />
            <span className="visually-hidden">{fill(dict.frame.account, { name: user.fullName })}</span>
          </Link>
        }
      />
      <Rail
        links={buttonsFor(user.role, dict)}
        late={{ icon: "alert", href: lateAt, label: dict.sessions.needsUpdate, count: "late", countText }}
        writesReports={isStaff}
        theme={resolveTheme(jar.get(THEME_COOKIE)?.value)}
        labels={dict.frame}
        failedText={dict.errors.noAnswer}
      />
      <div className="content">{children}</div>
    </div>
  );
}
