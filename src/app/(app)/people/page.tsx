import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import lists from "@/components/app/lists.module.css";
import { AppLink } from "@/components/ui/AppLink";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { DataTable } from "@/components/ui/DataTable";
import { Disclosure } from "@/components/ui/Disclosure";
import { TextField } from "@/components/ui/Field";
import { Initials } from "@/components/ui/Initials";
import { Panel } from "@/components/ui/Panel";
import { SelectField } from "@/components/ui/SelectField";
import { Tag } from "@/components/ui/Tag";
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
    <AppShell page={page} title={dict.nav.peopleAndAccess}>
      <Panel
        id="everyone"
        title={text.all}
        about={dict.panels.everyone}
        aside={
          <ButtonLink href="/data-requests" variant="ghost">
            {dict.nav.dataRequests}
          </ButtonLink>
        }
      >
        <DataTable
          id="people"
          caption={text.all}
          captionHidden
          columns={[
            {
              key: "name",
              header: text.name,
              isRowHeader: true,
              width: 360,
              render: (row) => (
                <div className="person">
                  <Initials name={row.name} />
                  <div>
                    <AppLink href={`/people/${row.id}`}>{row.name}</AppLink>
                    <p className="muted-text">{row.email ?? dict.common.none}</p>
                  </div>
                </div>
              ),
            },
            {
              key: "role",
              state: true,
              header: dict.auth.inviteRoleLabel,
              width: 350,
              render: (row) => (
                <span>
                  {dict.roles[row.role]}
                  {row.status === "closed" ? <span className={lists.narrowOnly}>, {text.closedState}</span> : null}
                </span>
              ),
            },
            { key: "joined", header: text.joined, nowrap: true, wideOnly: true, width: 260, render: (row) => formatIstDate(row.createdAt, dict.brand.dateLocale) },
            {
              key: "account",
              header: text.account,
              wideOnly: true,
              render: (row) => <Tag>{row.status === "closed" ? text.closedState : text.active}</Tag>,
            },
          ]}
          rows={people}
          getRowKey={(row) => row.id}
        />
      </Panel>
      <div className={`pair ${lists.even}`}>
        <Panel id="invite" title={dict.auth.inviteHeading} about={dict.auth.inviteIntro} showAbout>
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
              options={ROLES.filter((role) => role !== "founder")
                .reverse()
                .map((role) => ({ value: role, label: dict.roles[role] }))}
            />
          </ApiForm>
        </Panel>
        {staff.length > 0 ? (
          <Panel id="second-step" title={dict.auth.mfaResetHeading} about={dict.auth.mfaResetIntro} showAbout>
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
          </Panel>
        ) : null}
      </div>
      {invitations.length > 0 ? (
        <Panel id="waiting" title={text.waiting} about={text.waitingIntro} showAbout>
          <DataTable
            id="invitations"
            caption={text.waiting}
            captionHidden
            columns={[
              { key: "email", header: dict.privacy.email, isRowHeader: true, width: 360, render: (row) => row.email },
              {
                key: "role",
                header: dict.auth.inviteRoleLabel,
                width: 350,
                render: (row) => (row.startupName ? `${dict.roles[row.role]} (${row.startupName})` : dict.roles[row.role]),
              },
              { key: "until", header: text.worksUntil, nowrap: true, width: 260, render: (row) => formatIstDate(row.expiresAt, dict.brand.dateLocale) },
              {
                key: "action",
                header: dict.common.actions,
                render: (row) => (
                  <ApiForm
                    action={`/api/auth/invitations/${row.id}/withdraw`}
                    submitLabel={text.withdraw}
                    about={row.email}
                    failedText={dict.errors.noAnswer}
                    variant="secondary"
                  />
                ),
              },
            ]}
            rows={invitations}
            getRowKey={(row) => row.id}
          />
        </Panel>
      ) : null}
      <div>
        <Panel id="rules" title={dict.auth.roleRulesSummaryHeading} about={dict.panels.rulesAll} hideTitle>
          <Disclosure summary={dict.auth.roleRulesSummaryHeading}>
            <DataTable
              id="role-rules"
              caption={dict.auth.rulesCaptionAll}
              captionHidden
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
          </Disclosure>
        </Panel>
        <Panel id="changes" title={text.changes} about={text.changesIntro} hideTitle>
          <Disclosure summary={text.changes}>
            <p className="muted-text">{text.changesIntro}</p>
            <DataTable
              id="changes"
              caption={text.changesCaption}
              captionHidden
              columns={[
                {
                  key: "when",
                  header: text.when,
                  isRowHeader: true,
                  width: 360,
                  render: (row) => formatIstDateTime(row.at, dict.brand.dateLocale),
                },
                { key: "who", header: text.who, width: 350, render: (row) => row.who ?? text.system },
                {
                  key: "what",
                  header: text.what,
                  render: (row) => [text.changeNames[row.action] ?? row.action, text.recordNames[row.recordType]].filter(Boolean).join(": "),
                },
              ]}
              rows={changes}
              getRowKey={(row) => row.id}
            />
          </Disclosure>
        </Panel>
      </div>
    </AppShell>
  );
}
