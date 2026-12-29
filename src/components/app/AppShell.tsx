import type { ReactNode } from "react";
import { LiveWatch } from "@/components/app/LiveWatch";
import { PageTitle } from "@/components/ui/AppHeader";
import type { PageContext } from "@/features/auth/guard";
import { countWaiting } from "@/features/today/waiting";
import { withUserDb } from "@/lib/db";
import { TellWaiting, type WaitingCounts } from "@/lib/waiting";

export interface AppShellProps {
  /** Notes for this session can be sent from this page. */
  canSend?: boolean;
  page: PageContext;
  /** What the browser tab and a screen reader call this page. */
  title: string;
  /** From a page that has counted already. */
  waiting?: WaitingCounts;
  children: ReactNode;
}

export async function AppShell({ page, title, children, waiting: counted, canSend = true }: AppShellProps) {
  const { user, dict } = page;
  const waiting = counted ?? (await withUserDb(user.id, (client) => countWaiting(client, user, dict)));
  return (
    <>
      <PageTitle>{title}</PageTitle>
      <TellWaiting {...waiting} />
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
        {children}
      </main>
    </>
  );
}
