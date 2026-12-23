import { AppShell } from "@/components/app/AppShell";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import { Initials } from "@/components/ui/Initials";
import { Panel } from "@/components/ui/Panel";
import {
  AdminMfaResetPanel,
  AdminQuickInvite,
  SessionControls,
} from "@/components/auth/SessionControls";
import { listMfaStaffForAdmin, listOwnSessions } from "@/features/auth/repo";
import { requirePage } from "@/features/auth/guard";
import { ROLE_RULE_KEYS, type RoleRuleKey } from "@/features/auth/types";

export const dynamic = "force-dynamic";

interface RoleRuleRowView {
  key: RoleRuleKey;
  record: string;
  admin: string;
  portfolio_manager: string;
  mentor: string;
  founder: string;
}

export default async function WorkspacePage() {
  const page = await requirePage();
  const { user, dict } = page;
  const sessions = await listOwnSessions(user.id);
  const staffList = user.role === "admin" ? await listMfaStaffForAdmin(user.id) : [];

  const ruleRows: RoleRuleRowView[] = ROLE_RULE_KEYS.map((key) => ({
    key,
    ...dict.roleRules[key],
  }));

  const ruleColumns: ReadonlyArray<TableColumn<RoleRuleRowView>> = [
    {
      key: "record",
      header: dict.auth.recordHeader,
      isRowHeader: true,
      render: (row) => row.record,
    },
    {
      key: "access",
      header: dict.roles[user.role],
      render: (row) => row[user.role],
    },
  ];

  const allRoleColumns: ReadonlyArray<TableColumn<RoleRuleRowView>> = [
    { key: "record", header: dict.auth.recordHeader, isRowHeader: true, render: (row) => row.record },
    { key: "admin", header: dict.roles.admin, render: (row) => row.admin },
    {
      key: "pm",
      header: dict.roles.portfolio_manager,
      render: (row) => row.portfolio_manager,
    },
    { key: "mentor", header: dict.roles.mentor, render: (row) => row.mentor },
    { key: "founder", header: dict.roles.founder, render: (row) => row.founder },
  ];

  return (
    <AppShell page={page} active={null} returnTo="/workspace">
      <div className="stack-12">
        <h1 tabIndex={-1}>{dict.auth.roleHomeTitle}</h1>
        <div className="row-wrap">
          <Initials name={user.fullName} />
          <p>
            <strong>{user.fullName}</strong> ({dict.roles[user.role]})
          </p>
        </div>
        <p className="muted-text">{dict.auth.roleHomeIntro}</p>
      </div>

      <section id="sessions" className="stack-12" aria-labelledby="sessions-heading">
        <h2 id="sessions-heading">{dict.auth.sessionsHeading}</h2>
        <p className="muted-text">{dict.auth.sessionsIntro}</p>
        <SessionControls
          sessions={sessions}
          currentSessionId={user.sessionId}
          labels={dict.auth}
          commonLabels={dict.common}
        />
      </section>

      <section className="stack-12" aria-labelledby="rules-heading">
        <h2 id="rules-heading">{dict.auth.roleRulesSummaryHeading}</h2>
        <DataTable
          id="role-rules"
          caption={user.role === "admin" ? dict.auth.rulesCaptionAll : dict.auth.rulesCaptionOne}
          columns={user.role === "admin" ? allRoleColumns : ruleColumns}
          rows={ruleRows}
          getRowKey={(row) => row.key}
        />
      </section>

      {user.role === "admin" ? (
        <>
          <Panel className="stack-16">
            <h2>{dict.auth.inviteHeading}</h2>
            <p className="muted-text">{dict.auth.inviteIntro}</p>
            <AdminQuickInvite
              labels={dict.auth}
              roleLabels={dict.roles}
              requiredText={dict.common.required}
            />
          </Panel>
          <Panel className="stack-16">
            <h2>{dict.auth.mfaResetHeading}</h2>
            <p className="muted-text">{dict.auth.mfaResetIntro}</p>
            <AdminMfaResetPanel
              staff={staffList.filter((s) => s.id !== user.id)}
              labels={dict.auth}
              roleLabels={dict.roles}
            />
          </Panel>
        </>
      ) : null}
    </AppShell>
  );
}
