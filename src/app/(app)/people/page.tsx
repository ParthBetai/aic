import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { AppLink } from "@/components/ui/AppLink";
import { DataTable } from "@/components/ui/DataTable";
import { TextField } from "@/components/ui/Field";
import { Panel } from "@/components/ui/Panel";
import { SelectField } from "@/components/ui/SelectField";
import styles from "@/components/ui/ui.module.css";
import { requirePage } from "@/features/auth/guard";
import { listMfaStaffForAdmin } from "@/features/auth/repo";
import { ROLE_RULE_KEYS } from "@/features/auth/types";
import { listChanges, listOpenInvitations, listPeople } from "@/features/people/repo";
import { withUserDb } from "@/lib/db";
import { formatIstDate, formatIstDateTime } from "@/lib/format";

const ROLES = ["admin", "portfolio_manager", "mentor", "founder"] as const;

export default async function PeoplePage() {
  const page = await requirePage({ roles: ["admin"] });
  const { user, dict } = page;
  const text = dict.people;
  const { people, invitations, changes } = await withUserDb(user.id, async (client) => ({
    people: await listPeople(client),
    invitations: await listOpenInvitations(client),
    changes: await listChanges(client, 100),
  }));
  const staff = (await listMfaStaffForAdmin(user.id)).filter((person) => person.id !== user.id);

  return (
    <AppShell page={page} title={dict.nav.peopleAndAccess} active={null} returnTo="/people">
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
          { key: "joined", header: text.joined, nowrap: true, render: (row) => formatIstDate(row.createdAt, dict.brand.dateLocale) },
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
        <div className={styles.narrow}>
          <ApiForm action="/api/auth/invitations" submitLabel={dict.auth.inviteButton} failedText={dict.auth.inviteFailed} reset>
            <TextField
              id="invite-email"
              name="email"
              type="email"
              autoComplete="off"
              label={dict.auth.emailLabel}
              required
              requiredText={dict.common.required}
            />
            <SelectField
              id="invite-role"
              name="role"
              label={dict.auth.inviteRoleLabel}
              // Founders are invited from their startup, so that they have one when they join.
              options={ROLES.filter((role) => role !== "founder").reverse().map((role) => ({ value: role, label: dict.roles[role] }))}
            />
          </ApiForm>
        </div>
      </Panel>
      {invitations.length > 0 ? (
        <section className="stack-12">
          <h2>{text.waiting}</h2>
          <p>{text.waitingIntro}</p>
          <DataTable
            id="invitations"
            caption={text.waiting}
            captionHidden
            columns={[
              { key: "email", header: dict.privacy.email, isRowHeader: true, render: (row) => row.email },
              {
                key: "role",
                header: dict.auth.inviteRoleLabel,
                render: (row) => (row.startupName ? `${dict.roles[row.role]} (${row.startupName})` : dict.roles[row.role]),
              },
              { key: "until", header: text.worksUntil, nowrap: true, render: (row) => formatIstDate(row.expiresAt, dict.brand.dateLocale) },
              {
                key: "action",
                header: dict.common.actions,
                render: (row) => (
                  <ApiForm
                    action={`/api/auth/invitations/${row.id}/withdraw`}
                    submitLabel={text.withdraw}
                    about={row.email}
                    failedText={dict.errors.notSaved}
                    variant="secondary"
                  />
                ),
              },
            ]}
            rows={invitations}
            getRowKey={(row) => row.id}
          />
        </section>
      ) : null}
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
      {staff.length > 0 ? (
        <Panel className="stack-16">
          <h2>{dict.auth.mfaResetHeading}</h2>
          <p className="muted-text">{dict.auth.mfaResetIntro}</p>
          <div className={styles.narrow}>
            <ApiForm
              action="/api/admin/mfa/reset"
              submitLabel={dict.auth.mfaResetButton}
              failedText={dict.auth.mfaResetFailed}
              variant="danger"
            >
              <SelectField
                id="mfa-reset-person"
                name="personId"
                label={dict.auth.mfaPersonHeader}
                options={staff.map((person) => ({
                  value: person.id,
                  label: `${person.fullName} (${dict.roles[person.role]})`,
                }))}
              />
            </ApiForm>
          </div>
        </Panel>
      ) : null}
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
