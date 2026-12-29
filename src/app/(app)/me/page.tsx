import { cookies } from "next/headers";
import { AppShell } from "@/components/app/AppShell";
import { ThemeButton } from "@/components/app/ThemeButton";
import { SessionControls } from "@/components/auth/SessionControls";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { DataTable } from "@/components/ui/DataTable";
import { Disclosure } from "@/components/ui/Disclosure";
import { Initials } from "@/components/ui/Initials";
import { Panel } from "@/components/ui/Panel";
import { requirePage } from "@/features/auth/guard";
import { listOwnSessions } from "@/features/auth/repo";
import { ROLE_RULE_KEYS } from "@/features/auth/types";
import { resolveTheme, THEME_COOKIE } from "@/lib/theme";

export default async function MePage() {
  const page = await requirePage();
  const { user, dict } = page;
  const sessions = await listOwnSessions(user.id);
  const theme = resolveTheme((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <AppShell page={page} title={dict.auth.roleHomeTitle}>
      <div className="title-row">
        <h1 tabIndex={-1}>{dict.auth.roleHomeTitle}</h1>
      </div>
      <Panel id="you" title={dict.panels.youTitle} about={dict.panels.you}>
        <div className="person">
          <Initials name={user.fullName} />
          <p>
            <strong>{user.fullName}</strong> ({dict.roles[user.role]})
          </p>
        </div>
        <div>
          <ButtonLink href="/my-data">{dict.privacy.myData}</ButtonLink>
        </div>
      </Panel>

      <Panel id="colours" title={dict.panels.coloursTitle} about={dict.panels.colours} showAbout>
        <div>
          <ThemeButton theme={theme} labels={dict.frame} />
        </div>
      </Panel>

      <Panel id="devices" title={dict.auth.sessionsHeading} about={dict.auth.sessionsIntro} showAbout>
        <SessionControls
          userId={user.id}
          sessions={sessions}
          currentSessionId={user.sessionId}
          labels={dict.auth}
          commonLabels={dict.common}
          dateLocale={dict.brand.dateLocale}
        />
      </Panel>

      <Panel id="rules" title={dict.auth.roleRulesSummaryHeading} about={dict.panels.rulesOwn}>
        <Disclosure summary={dict.auth.rulesCaptionOne}>
          <DataTable
            id="role-rules"
            caption={dict.auth.rulesCaptionOne}
            captionHidden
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
        </Disclosure>
      </Panel>
    </AppShell>
  );
}
