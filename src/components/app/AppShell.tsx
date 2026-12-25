import type { ReactNode } from "react";
import { LiveWatch } from "@/components/app/LiveWatch";
import { AppHeader } from "@/components/ui/AppHeader";
import { STAFF, type PageContext } from "@/features/auth/guard";
import type { UserRole } from "@/features/auth/types";

type NavKey = "today" | "home" | "help" | "me" | "startups" | "mentoring" | "sessions" | "myTime" | "reports";

const HREF: Record<NavKey, string> = {
  today: "/today",
  home: "/home",
  help: "/help",
  me: "/me",
  startups: "/startups",
  mentoring: "/sessions",
  sessions: "/sessions",
  myTime: "/my-time",
  reports: "/reports",
};

const MENU: Record<UserRole, ReadonlyArray<NavKey>> = {
  admin: ["today", "startups", "mentoring", "reports"],
  portfolio_manager: ["today", "startups", "mentoring", "reports"],
  mentor: ["home", "startups", "myTime", "me"],
  founder: ["home", "sessions", "help", "me"],
};

export interface AppShellProps {
  /** Notes for this session can be sent from this page. */
  canSend?: boolean;
  page: PageContext;
  /** What the browser tab and a screen reader call this page. */
  title: string;
  active: NavKey | null;
  /** This page's own address, so a language change comes back to it. */
  returnTo: string;
  children: ReactNode;
}

export function AppShell({ page, title, active, returnTo, children, canSend = true }: AppShellProps) {
  const { user, locale, dict } = page;
  return (
    <>
      <AppHeader
        title={title}
        locale={locale}
        returnTo={returnTo}
        navItems={MENU[user.role].map((key) => ({
          href: HREF[key],
          label: dict.nav[key],
          active: active !== null && HREF[key] === HREF[active],
        }))}
        accountLink={STAFF.includes(user.role) ? { href: "/me", label: user.fullName } : undefined}
      />
      <LiveWatch
        userId={user.id}
        pulse={page.pulse}
        sessionId={page.sessionId}
        canSend={canSend}
        labels={{
          offline: dict.common.offline,
          unsent: dict.room.unsent,
          openUnsent: dict.room.openUnsent,
          readUnsent: dict.room.readUnsent,
          removeUnsent: dict.room.removeUnsent,
        }}
      />
      <main id="main-content" className="shell-main stack-32">
        {children}
      </main>
    </>
  );
}
