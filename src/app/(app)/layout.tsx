import { cookies } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";
import { Rail, type RailProps } from "@/components/app/Rail";
import { AppHeader } from "@/components/ui/AppHeader";
import { Initials } from "@/components/ui/Initials";
import type { NavItem } from "@/components/ui/NavLinks";
import { STAFF } from "@/features/auth/guard";
import { getCurrentSessionUser } from "@/features/auth/service";
import type { UserRole } from "@/features/auth/types";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";
import type { Dictionary } from "@/i18n/en";
import { resolveTheme, THEME_COOKIE } from "@/lib/theme";

function menuFor(role: UserRole, { nav, guide: { items } }: Dictionary): NavItem[] {
  const journeys = { href: "/journeys", label: nav.journeys, about: items.journeys };
  const startups = { href: "/startups", label: nav.startups, about: items.startups, also: ["/cohorts"] };
  const sessions = { href: "/sessions", label: nav.sessions, about: items.sessions };
  const home = { href: "/home", label: nav.home, about: items.home };
  const me = { href: "/me", label: nav.me, about: items.me, also: ["/my-data"] };
  if (role === "founder") return [home, journeys, sessions, { href: "/help", label: nav.help, about: items.help }, me];
  if (role === "mentor") return [home, journeys, startups, sessions, { href: "/my-time", label: nav.myTime, about: items.myTime }, me];
  return [
    { href: "/today", label: nav.today, about: items.today },
    journeys,
    startups,
    { href: "/mentors", label: nav.mentors, about: items.mentors, also: ["/requests"] },
    sessions,
    ...(role === "admin" ? [{ href: "/people", label: nav.people, about: items.people, also: ["/data-requests"] }] : []),
    { href: "/reports", label: nav.reports, about: items.reports },
  ];
}

function linksFor(role: UserRole, { frame, guide: { items } }: Dictionary): RailProps["links"] {
  const find = { icon: "search" as const, href: "/startups#startup-search", label: frame.search, about: items.search };
  if (role === "founder") return [{ icon: "plus", href: "/help", label: frame.newRequest, about: items.help }];
  if (role === "mentor") return [{ icon: "calendar", href: "/my-time", label: frame.newTime, about: items.myTime }, find];
  return [
    { icon: "plus", href: "/sessions/new", label: frame.newSession, about: items.newSession },
    find,
    ...(role === "admin" ? [{ icon: "send" as const, href: "/people#invite-heading", label: frame.invite, about: items.invite }] : []),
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
  const [firstName, ...otherNames] = user.fullName.split(" ");
  return (
    <div className="frame">
      <AppHeader
        locale={locale}
        navItems={menuFor(user.role, dict)}
        account={
          <Link href="/me" className={isStaff ? "account" : "account account-wide"} data-guide={dict.guide.account}>
            <Initials name={user.fullName} />
            <span>
              {firstName}
              <span className="account-rest"> {otherNames.join(" ")}</span>
            </span>
          </Link>
        }
      />
      {/* The page comes before the side bar, as it does on a phone. A wide screen puts the bar beside it. */}
      <div className="content">{children}</div>
      <Rail
        userId={user.id}
        links={linksFor(user.role, dict)}
        waiting={{ href: isStaff ? "/today" : "/home", label: dict.today.decisions, about: dict.guide.items.waiting }}
        writesReports={isStaff}
        theme={resolveTheme(jar.get(THEME_COOKIE)?.value)}
        labels={dict.frame}
        guideLabels={dict.guide}
        failedText={dict.errors.noAnswer}
      />
    </div>
  );
}
