import { notFound } from "next/navigation";
import { AppShell } from "@/components/app/AppShell";
import { WrapUp } from "@/components/app/WrapUp";
import styles from "@/components/ui/ui.module.css";
import { requirePage } from "@/features/auth/guard";
import { getSession, listActions, listParticipants, recorded } from "@/features/sessions/repo";
import { speechFor } from "@/features/speech/repo";
import { withUserDb } from "@/lib/db";
import { formatIstDateTime } from "@/lib/format";
import { Panel } from "@/components/ui/Panel";
import { BackLink } from "@/components/ui/BackLink";

export default async function WrapUpPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = await requirePage({ roles: ["mentor"], sessionId: id });
  const { dict, user } = page;
  const data = await withUserDb(user.id, async (client) => {
    const session = await getSession(client, id);
    return session
      ? {
          session,
          people: await listParticipants(client, session.assignmentId),
          actions: await listActions(client, id),
          speech: await speechFor(client, user.id),
        }
      : null;
  });
  if (!data || data.session.outcome === "cancelled") notFound();
  const { session, people, actions, speech } = data;

  return (
    <AppShell page={page} title={session.title}>
      <div className="title-row">
        <BackLink href="/home">{dict.nav.home}</BackLink>
      </div>
      <Panel id="after" title={dict.today.writeNotes} about={dict.panels.wrapUpSteps} className="step-main">
        <p className={styles.userText}>
          {session.title}, {session.startupName}
          {dict.brand.stop} {formatIstDateTime(session.startsAt, dict.brand.dateLocale)}
        </p>
        {session.startsAt > new Date() ? (
          <p>{dict.errors.session_not_started}</p>
        ) : (
          <WrapUp
            userId={user.id}
            userName={user.fullName.split(" ")[0] ?? user.fullName}
            sessionId={id}
            saved={{ body: session.note.body, version: session.note.version }}
            alreadyShared={session.outcome === "held" && (actions.length > 0 || session.note.nothing)}
            outcome={recorded(session.outcome)}
            people={people}
            speech={speech}
            dict={{ wrapUp: dict.wrapUp, room: dict.room, errors: dict.errors, page: dict.page, speech: dict.speech, brand: dict.brand }}
          />
        )}
      </Panel>
    </AppShell>
  );
}
