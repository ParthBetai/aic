import type { ReactNode } from "react";
import { LiveWatch } from "@/components/app/LiveWatch";
import { QuickActions } from "@/components/app/QuickActions";
import { PageTitle } from "@/components/ui/AppHeader";
import { PageTop, type PageTopProps } from "@/components/ui/PageTop";
import type { PageContext } from "@/features/auth/guard";
import { countWaiting } from "@/features/today/waiting";
import { withUserDb } from "@/lib/db";
import { TellWaiting } from "@/lib/waiting";

export interface AppShellProps extends Pick<PageTopProps, "lead" | "back" | "tag" | "tall"> {
  /** Notes for this session can be sent from this page. */
  canSend?: boolean;
  page: PageContext;
  /** What the browser tab calls this page. */
  title: string;
  /** The title on the page, where it says something else. */
  heading?: string;
  /** What can be done with the whole page, in place of the quick actions. The main one is a primary button. */
  actions?: ReactNode;
  /** The address of this page, where one of the quick actions leads to it. */
  here?: string;
  /** From a page that has counted already. */
  waiting?: number;
  children: ReactNode;
}

/** A page inside the frame: its red field first, then what is on it. One row of actions stands in it: the quick ones, or on a page with a way back its own. */
export async function AppShell({ page, title, heading, actions, here, children, waiting: counted, canSend = true, ...top }: AppShellProps) {
  const { user, dict } = page;
  const waiting = counted ?? (await withUserDb(user.id, (client) => countWaiting(client, user, dict)));
  return (
    <>
      <PageTitle>{title}</PageTitle>
      <TellWaiting n={waiting} />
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
      <main id="main-content" className="shell-main">
        <PageTop {...top} title={heading ?? title}>
          {actions ?? (top.back ? null : <QuickActions role={user.role} dict={dict} waiting={waiting} here={here} />)}
        </PageTop>
        {children}
      </main>
    </>
  );
}
