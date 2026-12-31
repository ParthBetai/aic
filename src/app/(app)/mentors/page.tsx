import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { AppLink } from "@/components/ui/AppLink";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import { Disclosure } from "@/components/ui/Disclosure";
import { EmptyState } from "@/components/ui/EmptyState";
import { TextAreaField, TextField } from "@/components/ui/Field";
import { Initials } from "@/components/ui/Initials";
import { Panel } from "@/components/ui/Panel";
import { SelectField } from "@/components/ui/SelectField";
import styles from "@/components/ui/ui.module.css";
import { APP_CONFIG } from "@/config/app";
import { requirePage, STAFF } from "@/features/auth/guard";
import { listMentors, type MentorRow } from "@/features/mentoring/repo";
import { listStartups, type Vertical } from "@/features/startups/repo";
import { count } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { istDay } from "@/lib/format";

export default async function MentorsPage() {
  const page = await requirePage({ roles: STAFF });
  const { dict, user } = page;
  const isAdmin = user.role === "admin";
  const { mentors, startups } = await withUserDb(user.id, async (client) => ({
    mentors: await listMentors(client),
    startups: isAdmin ? (await listStartups(client)).filter((startup) => startup.status === "active") : [],
  }));
  const text = dict.mentors;

  const columns: TableColumn<MentorRow>[] = [
    {
      key: "name",
      header: text.mentor,
      isRowHeader: true,
      width: 360,
      render: (row) => (
        <span className="person">
          <Initials name={row.name} />
          <AppLink href={`/mentors/${row.id}`}>{row.name}</AppLink>
        </span>
      ),
    },
    {
      key: "expertise",
      header: text.expertise,
      width: 350,
      render: (row) => row.expertise.join(", ") || dict.common.missingValue,
    },
    {
      key: "verticals",
      header: text.verticals,
      width: 360,
      render: (row) => row.verticals.map((vertical) => dict.values.vertical[vertical as Vertical]).join(", ") || dict.common.missingValue,
    },
  ];
  // A portfolio manager sees only some of each mentor's startups, so their total would be wrong.
  if (isAdmin) {
    columns.push({ key: "load", header: text.load, render: (row) => count(row.anchorLoad, text.loadValue) });
  }

  return (
    <AppShell page={page} title={text.title}>
      {mentors.length > 0 ? (
        <Panel id="all" title={text.caption} about={dict.panels.mentorList} hideTitle>
          <DataTable id="mentors" caption={text.caption} captionHidden columns={columns} rows={mentors} getRowKey={(row) => row.id} />
        </Panel>
      ) : (
        <EmptyState title={text.emptyTitle} body={text.emptyBody} />
      )}
      {isAdmin && mentors.length > 0 && startups.length > 0 ? (
        <Panel id="assign" title={text.assignTitle} about={text.assignIntro} hideTitle>
          <Disclosure summary={text.assignTitle}>
            <p className="muted-text">{text.assignIntro}</p>
            <ApiForm action="/api/assignments" submitLabel={text.assign} failedText={dict.errors.notSaved} reset>
              <SelectField
                id="mentorId"
                name="mentorId"
                label={text.mentor}
                options={[
                  { value: "", label: dict.page.chooseOne },
                  ...mentors.map((mentor) => ({
                    value: mentor.id,
                    label: `${mentor.name} (${count(mentor.anchorLoad, text.loadValue)})`,
                  })),
                ]}
                required
                requiredText={dict.common.required}
              />
              <SelectField
                id="startupId"
                name="startupId"
                label={dict.startups.startup}
                options={[
                  { value: "", label: dict.page.chooseOne },
                  ...startups.map((startup) => ({ value: startup.id, label: startup.name })),
                ]}
                required
                requiredText={dict.common.required}
              />
              <div className={styles.formGrid}>
                <TextField
                  id="startsOn"
                  name="startsOn"
                  type="date"
                  label={text.startsOn}
                  defaultValue={istDay()}
                  required
                  requiredText={dict.common.required}
                />
                <TextField
                  id="months"
                  name="months"
                  type="number"
                  min={1}
                  max={36}
                  label={text.months}
                  defaultValue={APP_CONFIG.anchorMinMonths}
                  required
                  requiredText={dict.common.required}
                />
              </div>
              <TextAreaField id="overrideReason" name="overrideReason" label={text.reason} hint={text.reasonHint} maxLength={500} />
            </ApiForm>
          </Disclosure>
        </Panel>
      ) : null}
    </AppShell>
  );
}
