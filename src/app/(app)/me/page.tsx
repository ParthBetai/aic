import { AppShell } from "@/components/app/AppShell";
import { SessionControls } from "@/components/auth/SessionControls";
import { AppLink } from "@/components/ui/AppLink";
import { DataTable } from "@/components/ui/DataTable";
import { Initials } from "@/components/ui/Initials";
import { requirePage } from "@/features/auth/guard";
import { listOwnSessions } from "@/features/auth/repo";
import { ROLE_RULE_KEYS } from "@/features/auth/types";

export default async function MePage() {
  const page = await requirePage();
  const { user, dict } = page;
  const sessions = await listOwnSessions(user.id);

  return (
    <AppShell page={page} title={dict.auth.roleHomeTitle} active="me" returnTo="/me">
      <div className="stack-12">
        <h1 tabIndex={-1}>{dict.auth.roleHomeTitle}</h1>
        <div className="row-wrap">
          <Initials name={user.fullName} />
          <p>
            <strong>{user.fullName}</strong> ({dict.roles[user.role]})
          </p>
        </div>
        <p>
          <AppLink href="/my-data">{dict.privacy.myData}</AppLink>
        </p>
        {user.role === "admin" ? (
          <>
            <p>
              <AppLink href="/people">{dict.nav.peopleAndAccess}</AppLink>
            </p>
            <p>
              <AppLink href="/data-requests">{dict.nav.dataRequests}</AppLink>
            </p>
          </>
        ) : null}
      </div>

      <section id="sessions" className="stack-12" aria-labelledby="sessions-heading">
        <h2 id="sessions-heading">{dict.auth.sessionsHeading}</h2>
        <p className="muted-text">{dict.auth.sessionsIntro}</p>
        <SessionControls
          sessions={sessions}
          currentSessionId={user.sessionId}
          labels={dict.auth}
          commonLabels={dict.common}
          dateLocale={dict.brand.dateLocale}
        />
      </section>

      <section className="stack-12" aria-labelledby="rules-heading">
        <h2 id="rules-heading">{dict.auth.roleRulesSummaryHeading}</h2>
        <DataTable
          id="role-rules"
          caption={dict.auth.rulesCaptionOne}
          columns={[
            {
              key: "record",
              header: dict.auth.recordHeader,
              isRowHeader: true,
              render: (key) => dict.roleRules[key].record,
            },
            { key: "access", header: dict.roles[user.role], render: (key) => dict.roleRules[key][user.role] },
          ]}
          rows={ROLE_RULE_KEYS}
          getRowKey={(key) => key}
        />
      </section>
    </AppShell>
  );
}
