import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { AppLink } from "@/components/ui/AppLink";
import { DataTable } from "@/components/ui/DataTable";
import { Disclosure } from "@/components/ui/Disclosure";
import { TextAreaField, TextField } from "@/components/ui/Field";
import { Initials } from "@/components/ui/Initials";
import { Tag } from "@/components/ui/Tag";
import { Panel } from "@/components/ui/Panel";
import { requirePage } from "@/features/auth/guard";
import { listDataRequests, listNotices, listRetention } from "@/features/privacy/repo";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatIstDate, formatIstDateTime, istDay } from "@/lib/format";

export default async function DataRequestsPage() {
  const page = await requirePage({ roles: ["admin"] });
  const { user, dict } = page;
  const text = dict.privacy;
  const locale = dict.brand.dateLocale;
  const today = istDay();
  const { requests, retention, notices } = await withUserDb(user.id, async (client) => ({
    requests: await listDataRequests(client),
    retention: await listRetention(client),
    notices: await listNotices(client),
  }));
  const nameOf = (labels: Record<string, string>, key: string) => labels[key] ?? key;
  const removedText = (removed: Record<string, number>) => {
    const some = Object.entries(removed).filter(([, n]) => n > 0);
    return some.map(([key, n]) => `${nameOf(text.removedNames, key)}: ${n}`).join(", ") || text.nothingRemoved;
  };
  const field = { required: true, requiredText: dict.common.required };

  return (
    <AppShell page={page} title={dict.nav.dataRequests} back={{ href: "/people", label: dict.nav.people }}>
      <Panel id="queue" title={text.queueCaption} about={dict.panels.queue}>
        {requests.length === 0 ? <p>{text.queueEmpty}</p> : null}
        {requests.length > 0 ? (
          <DataTable
            id="data-requests"
            caption={text.queueCaption}
            captionHidden
            columns={[
              {
                key: "type",
                header: text.request,
                isRowHeader: true,
                width: 360,
                render: (row) => (
                  <div className="person">
                    <Initials name={row.personName} />
                    <div>
                      <AppLink href={`/data-requests/${row.id}`}>{text.types[row.type]}</AppLink>
                      <p className="muted-text">
                        {row.personName} ({dict.roles[row.personRole]})
                      </p>
                    </div>
                  </div>
                ),
              },
              { key: "asked", header: text.asked, nowrap: true, wideOnly: true, width: 350, render: (row) => formatIstDate(row.createdAt, locale) },
              { key: "due", header: text.due, nowrap: true, width: 260, render: (row) => formatIstDate(row.dueOn, locale) },
              {
                key: "state",
                state: true,
                header: dict.common.status,
                render: (row) =>
                  row.closedAt ? (
                    <Tag>
                      {fill(row.status === "completed" ? text.doneOn : text.refusedOn, { date: formatIstDate(row.closedAt, locale) })}
                    </Tag>
                  ) : (
                    <Tag tone={row.dueOn < today ? "attention" : "neutral"}>{row.dueOn < today ? text.late : text.open}</Tag>
                  ),
              },
            ]}
            rows={requests}
            getRowKey={(row) => row.id}
          />
        ) : null}
      </Panel>

      <div className="pair">
        <Panel id="retention" title={text.retention} about={text.retentionIntro} showAbout>
          <div>
            {retention.rules.map((rule) => (
              <Disclosure key={rule.id} summary={fill(nameOf(text.retentionRules, rule.recordType), { n: rule.days })}>
                <ApiForm
                  action={`/api/retention/${rule.id}`}
                  submitLabel={text.saveDays}
                  failedText={dict.errors.notSaved}
                >
                  <TextField
                    id={`days-${rule.recordType}`}
                    name="days"
                    type="number"
                    min={30}
                    max={3650}
                    label={text.days}
                    hint={text.daysHint}
                    defaultValue={rule.days}
                    {...field}
                  />
                </ApiForm>
              </Disclosure>
            ))}
          </div>
          <div className="stack-16">
            <h3>{text.runs}</h3>
            {retention.runs.length > 0 ? (
              <ul className="plain-list">
                {retention.runs.map((run) => (
                  <li key={run.id}>
                    {fill(run.dryRun ? text.runDry : text.runReal, {
                      date: formatIstDateTime(run.at, locale),
                      removed: removedText(run.removed),
                    })}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted-text">{text.runsNone}</p>
            )}
          </div>
        </Panel>
        <NoticeSection dict={dict} current={notices[0]?.version ?? null} field={field} />
      </div>
    </AppShell>
  );
}

function NoticeSection({
  dict,
  current,
  field,
}: {
  dict: Dictionary;
  current: string | null;
  field: { required: boolean; requiredText: string };
}) {
  const text = dict.privacy;
  return (
    <Panel id="notice" title={dict.auth.noticeHeading} about={dict.panels.notice}>
      <p>
        {current ? fill(text.noticeCurrent, { version: current }) : text.noticeNone} <AppLink href="/notice">{text.readNotice}</AppLink>
      </p>
      <Disclosure summary={text.noticeNew}>
        <ApiForm action="/api/notices" submitLabel={text.noticePublish} failedText={dict.errors.notSaved} reset>
          <TextField id="version" name="version" label={text.noticeVersion} hint={text.noticeVersionHint} maxLength={40} {...field} />
          <TextAreaField id="en" name="en" label={text.noticeEnglish} hint={text.noticeHint} rows={8} maxLength={20_000} {...field} />
          <TextAreaField id="hi" name="hi" label={text.noticeHindi} rows={8} maxLength={20_000} {...field} />
        </ApiForm>
      </Disclosure>
    </Panel>
  );
}
