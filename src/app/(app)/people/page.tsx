import { AppShell } from "@/components/app/AppShell";
import { AdminMfaResetPanel, AdminQuickInvite } from "@/components/auth/SessionControls";
import { AppLink } from "@/components/ui/AppLink";
import { DataTable } from "@/components/ui/DataTable";
import { Panel } from "@/components/ui/Panel";
import { requirePage } from "@/features/auth/guard";
import { listMfaStaffForAdmin } from "@/features/auth/repo";
import { ROLE_RULE_KEYS } from "@/features/auth/types";
import { listChanges, listPeople } from "@/features/people/repo";
import { withUserDb } from "@/lib/db";
import { formatIstDate, formatIstDateTime } from "@/lib/format";

const ROLES = ["admin", "portfolio_manager", "mentor", "founder"] as const;

export default async function PeoplePage() {
  const page = await requirePage({ roles: ["admin"] });
  const { user, dict } = page;
  const text = dict.people;
  const { people, changes } = await withUserDb(user.id, async (client) => ({
    people: await listPeople(client),
    changes: await listChanges(client, 100),
  }));
  const staff = await listMfaStaffForAdmin(user.id);

  return (
    <AppShell page={page} active={null} returnTo="/people">
      <h1>{dict.nav.peopleAndAccess}</h1>
      <DataTable
        id="people"
        caption={text.all}
        columns={[
          {
            key: "name",
            header: text.name,
            isRowHeader: true,
            render: (row) => <AppLink href={`/people/${row.id}`}>{row.name}</AppLink>,
          },
          { key: "role", header: dict.auth.inviteRoleLabel, render: (row) => dict.roles[row.role] },
          { key: "email", header: dict.privacy.email, render: (row) => row.email ?? dict.common.none },
          { key: "joined", header: text.joined, render: (row) => formatIstDate(row.createdAt, dict.brand.dateLocale) },
          {
            key: "account",
            header: text.account,
            render: (row) => (row.status === "closed" ? text.closedState : text.active),
          },
        ]}
        rows={people}
        getRowKey={(row) => row.id}
      />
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
      <section className="stack-12" aria-labelledby="changes-heading">
        <h2 id="changes-heading">{text.changes}</h2>
        <p>{text.changesIntro}</p>
        <DataTable
          id="changes"
          caption={text.changesCaption}
          columns={[
            {
              key: "when",
              header: text.when,
              isRowHeader: true,
              render: (row) => formatIstDateTime(row.at, dict.brand.dateLocale),
            },
            { key: "who", header: text.who, render: (row) => row.who ?? text.system },
            {
              key: "what",
              header: text.what,
              render: (row) =>
                [text.changeNames[row.action] ?? row.action, text.recordNames[row.recordType]].filter(Boolean).join(": "),
            },
          ]}
          rows={changes}
          getRowKey={(row) => row.id}
        />
      </section>
    </AppShell>
  );
}
