import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/ui/AppHeader";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import { Initials } from "@/components/ui/Initials";
import { Panel } from "@/components/ui/Panel";
import { Tag } from "@/components/ui/Tag";
import { AdminQuickInvite, SessionControls } from "@/components/auth/SessionControls";
import { listOwnSessions } from "@/features/auth/repo";
import { getCurrentSessionUser } from "@/features/auth/service";
import { ROLE_RULES_MATRIX, type RoleAccessRow } from "@/features/auth/types";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";

export const dynamic = "force-dynamic";

export default async function WorkspacePage() {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/sign-in");
  }
  if (user.mfaRequired && !user.mfaVerified) {
    redirect("/mfa");
  }

  const cookieStore = await cookies();
  const locale = resolveLocale(cookieStore.get(LOCALE_COOKIE_NAME)?.value ?? user.language);
  const dict = getDictionary(locale);
  const sessions = await listOwnSessions(user.id);

  const ruleColumns: ReadonlyArray<TableColumn<RoleAccessRow>> = [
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

  const allRoleColumns: ReadonlyArray<TableColumn<RoleAccessRow>> = [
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
    <>
      <AppHeader
        locale={locale}
        returnTo="/workspace"
        navItems={[{ href: "/workspace", label: dict.nav.home, active: true }]}
        accountLink={{ href: "/workspace#sessions", label: user.fullName }}
      />
      <main id="main-content" className="shell-main stack-32">
        <div className="stack-12">
          <div className="row-wrap">
            <Tag tone="attention">{dict.home.gate1Badge}</Tag>
          </div>
          <h1 tabIndex={-1}>{dict.auth.roleHomeTitle}</h1>
          <div className="row-wrap">
            <Initials name={user.fullName} />
            <p>
              <strong>{user.fullName}</strong> — {dict.home.welcomeLine} {dict.roles[user.role]}.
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
            rows={ROLE_RULES_MATRIX}
            getRowKey={(row) => row.record}
          />
        </section>

        {user.role === "admin" ? (
          <Panel className="stack-16">
            <h2>{dict.auth.inviteHeading}</h2>
            <p className="muted-text">{dict.auth.inviteIntro}</p>
            <AdminQuickInvite
              labels={dict.auth}
              roleLabels={dict.roles}
              requiredText={dict.common.required}
            />
          </Panel>
        ) : null}
      </main>
    </>
  );
}
