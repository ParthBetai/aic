import { cookies } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";
import { GuideButton } from "@/components/app/GuideButton";
import { PrintPage } from "@/components/app/PrintPage";
import { quickItems } from "@/components/app/QuickActions";
import { AppHeader } from "@/components/ui/AppHeader";
import { Initials } from "@/components/ui/Initials";
import { MenuButton } from "@/components/ui/MenuButton";
import type { NavItem } from "@/components/ui/NavLinks";
import { STAFF } from "@/features/auth/guard";
import { getCurrentSessionUser } from "@/features/auth/service";
import type { UserRole } from "@/features/auth/types";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";
import type { Dictionary } from "@/i18n/en";

function menuFor(role: UserRole, dict: Dictionary): NavItem[] {
  const {
    nav,
    guide: { items },
  } = dict;
  const journeys = { href: "/journeys", label: nav.journeys, about: items.journeys };
  const startups = { href: "/startups", label: nav.startups, about: items.startups, also: ["/cohorts"] };
  const sessions = { href: "/sessions", label: nav.sessions, about: items.sessions, also: ["/requests"] };
  const home = { href: "/home", label: nav.home, about: items.home };
  const me = { href: "/me", label: nav.me, about: items.me, also: ["/my-data"] };
  if (role === "founder") return [home, journeys, sessions, { href: "/help", label: nav.help, about: items.help }, me];
  if (role === "mentor") return [home, journeys, startups, sessions, { href: "/my-time", label: nav.myTime, about: items.myTime }, me, ...quickItems(role, dict)];
  return [
    { href: "/today", label: nav.today, about: items.today },
    journeys,
    startups,
    { href: "/mentors", label: nav.mentors, about: items.mentors },
    sessions,
    ...(role === "admin" ? [{ href: "/people", label: nav.people, about: items.people, also: ["/data-requests"] }] : []),
    { href: "/reports", label: nav.reports, about: items.reports },
    { ...me, phoneOnly: true },
    ...quickItems(role, dict),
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
  return (
    <div className={user.role === "founder" ? "frame frame-short" : "frame"}>
      <AppHeader
        locale={locale}
        navItems={menuFor(user.role, dict)}
        help={<GuideButton userId={user.id} labels={dict.guide} failedText={dict.errors.noAnswer} />}
        account={
          <>
            <Link href="/me" className="account" data-guide={dict.guide.account}>
              <Initials name={user.fullName} />
              <span>{user.fullName}</span>
            </Link>
            <MenuButton open={dict.frame.menu} close={dict.frame.close} waiting={dict.today.decisions} guide={dict.guide.menuButton} />
          </>
        }
      />
      <div className="content">
        {children}
        <PrintPage label={dict.frame.print} writesReports={STAFF.includes(user.role)} failedText={dict.errors.noAnswer} />
      </div>
    </div>
  );
}
