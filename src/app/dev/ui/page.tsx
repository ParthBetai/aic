import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { AppHeader, PageTitle } from "@/components/ui/AppHeader";
import { AppLink } from "@/components/ui/AppLink";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { CheckboxField, TextAreaField, TextField } from "@/components/ui/Field";
import { Initials } from "@/components/ui/Initials";
import { Message } from "@/components/ui/Message";
import { Panel } from "@/components/ui/Panel";
import { SelectField } from "@/components/ui/SelectField";
import { Tag } from "@/components/ui/Tag";
import { getDictionary, LOCALE_COOKIE_NAME, resolveLocale } from "@/i18n";
import { isDevPagesEnabled } from "@/lib/env";
import { formatInr } from "@/lib/format";

export const dynamic = "force-dynamic";

interface DemoStartupRow {
  id: string;
  name: string;
  cohort: string;
  sessions: number;
  revenueInr: bigint;
  attention: boolean;
  statusLabel: string;
}

export default async function UiShowcasePage() {
  if (!isDevPagesEnabled()) {
    notFound();
  }

  const cookieStore = await cookies();
  const locale = resolveLocale(cookieStore.get(LOCALE_COOKIE_NAME)?.value);
  const dict = getDictionary(locale);
  const t = dict.uiShowcase;

  const rows: DemoStartupRow[] = [
    {
      id: "row-1",
      name: "Kaveri Soil Sensors",
      cohort: "Cohort 2026-A",
      sessions: 2,
      revenueInr: 1250000n,
      attention: false,
      statusLabel: t.tags.active,
    },
    {
      id: "row-2",
      name: "Narmada Assistive Devices with a Deliberately Long Registered Name",
      cohort: "Cohort 2026-A",
      sessions: 0,
      revenueInr: 480000n,
      attention: true,
      statusLabel: t.tags.attention,
    },
  ];

  const columns: ReadonlyArray<TableColumn<DemoStartupRow>> = [
    {
      key: "name",
      header: t.tableHeaders.startup,
      isRowHeader: true,
      render: (row) => row.name,
    },
    {
      key: "cohort",
      header: t.tableHeaders.cohort,
      render: (row) => row.cohort,
    },
    {
      key: "sessions",
      header: t.tableHeaders.sessions,
      numeric: true,
      render: (row) => String(row.sessions),
    },
    {
      key: "revenue",
      header: t.tableHeaders.revenue,
      numeric: true,
      render: (row) => formatInr(row.revenueInr),
    },
    {
      key: "status",
      header: t.tableHeaders.status,
      render: (row) => <Tag tone={row.attention ? "attention" : "active"}>{row.statusLabel}</Tag>,
    },
  ];

  return (
    <div className="lone-page">
      <PageTitle>{t.pageTitle}</PageTitle>
      <AppHeader
        locale={locale}
        navItems={[
          { href: "/dev/ui", label: t.pageTitle },
          { href: "/dev/inbox", label: dict.auth.devInboxLink },
        ]}
      />
      <div className="banner" role="status">
        {dict.common.offline}
      </div>
      <main id="main-content" className="shell-main">
        <div className="stack-8">
          <h1 tabIndex={-1}>{t.pageTitle}</h1>
          <p className="muted-text">{t.pageIntro}</p>
        </div>

        <Panel id="buttons" title={t.buttonsHeading}>
          <div className="row-wrap">
            <Button variant="primary">{t.primaryButton}</Button>
            <Button variant="secondary">{t.secondaryButton}</Button>
            <Button variant="danger">{t.destructiveButton}</Button>
            <Button variant="primary" size="large">
              {t.primaryButton} (56px)
            </Button>
            <Button variant="primary" disabled>
              {t.disabledButton}
            </Button>
            <AppLink href="/dev/ui">{t.inlineLink}</AppLink>
          </div>
          <div className="row-wrap">
            <Tag tone="neutral">{t.tags.neutral}</Tag>
            <Tag tone="attention">{t.tags.attention}</Tag>
            <Tag tone="active">{t.tags.active}</Tag>
            <Tag tone="error">{t.tags.error}</Tag>
          </div>
        </Panel>

        <Panel id="initials" title={t.initialsHeading}>
          <div className="row-wrap">
            <Initials name="Sunita Rao" />
            <span>Sunita Rao</span>
            <Initials name="Farhan Khan" />
            <span>Farhan Khan</span>
          </div>
        </Panel>

        <Panel id="forms" title={t.formsHeading}>
          <div className="stack-16" style={{ maxWidth: "560px" }}>
            <TextField
              id="demo-startup-name"
              name="startupName"
              label={t.textFieldLabel}
              hint={t.textFieldHint}
              required
              requiredText={dict.common.required}
            />
            <TextField id="demo-startup-error" name="startupNameError" label={t.textFieldLabel} error={t.textFieldError} defaultValue="" />
            <SelectField
              id="demo-vertical"
              name="vertical"
              label={t.selectLabel}
              options={[
                { value: "emerging_tech", label: t.selectOptions.emergingTech },
                { value: "social_business", label: t.selectOptions.socialBusiness },
                { value: "media_entertainment", label: t.selectOptions.mediaEntertainment },
              ]}
            />
            <TextAreaField id="demo-notes" name="notes" label={t.textareaLabel} placeholder={t.textareaPlaceholder} />
            <CheckboxField id="demo-nothing" name="nothingToFollowUp" label={t.checkboxLabel} />
          </div>
        </Panel>

        <Panel id="tables" title={t.tableHeading}>
          <DataTable
            id="demo-startups"
            caption={t.tableCaption}
            columns={columns}
            rows={rows}
            getRowKey={(row) => row.id}
            isRowAttention={(row) => row.attention}
          />
        </Panel>

        <Panel id="messages" title={t.messagesHeading}>
          <Message tone="info">{t.messageInfo}</Message>
          <Message tone="success" action={<Button variant="secondary">{dict.common.undo}</Button>}>
            {t.messageSuccess}
          </Message>
          <Message tone="warning">{t.messageWarning}</Message>
          <Message tone="error" action={<Button variant="secondary">{dict.common.retry}</Button>}>
            {t.messageError}
          </Message>
        </Panel>

        <Panel id="states" title={t.statesHeading}>
          <EmptyState title={t.emptyStateTitle} body={t.emptyStateBody} action={<Button variant="primary">{t.emptyStateAction}</Button>} />
          <Message tone="error" title={t.noPermissionTitle}>
            {t.noPermissionBody}
          </Message>
          <div className="stack-8" role="status" aria-busy="true">
            <span className="visually-hidden">{dict.common.loading}</span>
            <div className="skeleton-line" style={{ width: "45%" }} />
            <div className="skeleton-line" style={{ width: "80%" }} />
            <div className="skeleton-line" style={{ width: "65%" }} />
          </div>
        </Panel>

        <Panel id="dialog" title={t.dialogHeading}>
          <div>
            <ConfirmDialog
              triggerLabel={t.dialogOpenButton}
              title={t.dialogTitle}
              body={t.dialogBody}
              keepLabel={t.dialogKeepButton}
              confirmLabel={t.dialogConfirmButton}
              destructive
            />
          </div>
        </Panel>
      </main>
    </div>
  );
}
