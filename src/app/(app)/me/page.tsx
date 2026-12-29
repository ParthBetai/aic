import { AppShell } from "@/components/app/AppShell";
import { SessionControls } from "@/components/auth/SessionControls";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { DataTable } from "@/components/ui/DataTable";
import { Initials } from "@/components/ui/Initials";
import { Panel } from "@/components/ui/Panel";
import styles from "@/components/ui/ui.module.css";
import { requirePage } from "@/features/auth/guard";
import { listOwnSessions } from "@/features/auth/repo";
import { ROLE_RULE_KEYS } from "@/features/auth/types";

export default async function MePage() {
  const page = await requirePage();
  const { user, dict } = page;
  const sessions = await listOwnSessions(user.id);

  return (
    <AppShell page={page} title={dict.auth.roleHomeTitle}>
      <div className="title-row">
        <h1 tabIndex={-1}>{dict.auth.roleHomeTitle}</h1>
      </div>
      <div className={`${styles.card} row-wrap`}>
        <Initials name={user.fullName} />
        <p>
          <strong>{user.fullName}</strong> ({dict.roles[user.role]})
        </p>
        <div className="row-wrap">
          <ButtonLink href="/my-data">{dict.privacy.myData}</ButtonLink>
          {user.role === "admin" ? (
            <>
              <ButtonLink href="/people" variant="secondary">
                {dict.nav.peopleAndAccess}
              </ButtonLink>
              <ButtonLink href="/data-requests" variant="secondary">
                {dict.nav.dataRequests}
              </ButtonLink>
            </>
          ) : null}
        </div>
      </div>

      <Panel id="devices" title={dict.auth.sessionsHeading}>
        <p>{dict.auth.sessionsIntro}</p>
        <SessionControls
          userId={user.id}
          sessions={sessions}
          currentSessionId={user.sessionId}
          labels={dict.auth}
          commonLabels={dict.common}
          dateLocale={dict.brand.dateLocale}
        />
      </Panel>

      <Panel id="rules" title={dict.auth.roleRulesSummaryHeading}>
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
      </Panel>
    </AppShell>
  );
}
