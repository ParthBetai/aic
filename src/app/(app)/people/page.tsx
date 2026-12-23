import { AppShell } from "@/components/app/AppShell";
import { AdminMfaResetPanel, AdminQuickInvite } from "@/components/auth/SessionControls";
import { DataTable } from "@/components/ui/DataTable";
import { Panel } from "@/components/ui/Panel";
import { requirePage } from "@/features/auth/guard";
import { listMfaStaffForAdmin } from "@/features/auth/repo";
import { ROLE_RULE_KEYS } from "@/features/auth/types";

const ROLES = ["admin", "portfolio_manager", "mentor", "founder"] as const;

export default async function PeoplePage() {
  const page = await requirePage({ roles: ["admin"] });
  const { user, dict } = page;
  const staff = await listMfaStaffForAdmin(user.id);

  return (
    <AppShell page={page} active={null} returnTo="/people">
      <h1>{dict.nav.peopleAndAccess}</h1>
      <Panel className="stack-16">
        <h2>{dict.auth.inviteHeading}</h2>
        <p className="muted-text">{dict.auth.inviteIntro}</p>
        <AdminQuickInvite labels={dict.auth} roleLabels={dict.roles} requiredText={dict.common.required} />
      </Panel>
      <section className="stack-12" aria-labelledby="rules-heading">
        <h2 id="rules-heading">{dict.auth.roleRulesSummaryHeading}</h2>
        <DataTable
          id="role-rules"
          caption={dict.auth.rulesCaptionAll}
          columns={[
            {
              key: "record",
              header: dict.auth.recordHeader,
              isRowHeader: true,
              render: (key) => dict.roleRules[key].record,
            },
            ...ROLES.map((role) => ({
              key: role,
              header: dict.roles[role],
              render: (key: (typeof ROLE_RULE_KEYS)[number]) => dict.roleRules[key][role],
            })),
          ]}
          rows={ROLE_RULE_KEYS}
          getRowKey={(key) => key}
        />
      </section>
      <Panel className="stack-16">
        <h2>{dict.auth.mfaResetHeading}</h2>
        <p className="muted-text">{dict.auth.mfaResetIntro}</p>
        <AdminMfaResetPanel
          staff={staff.filter((person) => person.id !== user.id)}
          labels={dict.auth}
          roleLabels={dict.roles}
        />
      </Panel>
    </AppShell>
  );
}
