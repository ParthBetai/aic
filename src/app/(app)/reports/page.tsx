import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { PrintButton } from "@/components/app/PrintButton";
import { AppLink } from "@/components/ui/AppLink";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import { Disclosure } from "@/components/ui/Disclosure";
import { EmptyState } from "@/components/ui/EmptyState";
import { TextAreaField } from "@/components/ui/Field";
import { Panel } from "@/components/ui/Panel";
import styles from "@/components/ui/ui.module.css";
import { requirePage, STAFF } from "@/features/auth/guard";
import { countMonth, isMonth, MEASURE_KEYS, shiftMonth, SPLIT_KEYS, type CountRow, type Split } from "@/features/reports/counts";
import { listReportNotes, noteScope } from "@/features/reports/notes";
import type { Stage, Vertical } from "@/features/startups/repo";
import { fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatIstDate, formatMonth, istDay } from "@/lib/format";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const page = await requirePage({ roles: STAFF });
  const { dict, user } = page;
  const asked = (await searchParams).month;
  const month = isMonth(asked) ? asked : istDay().slice(0, 7);
  const { counts, notes } = await withUserDb(user.id, async (client) => ({
    counts: await countMonth(client, month),
    notes: await listReportNotes(client, month),
  }));
  const ownNote = notes.find((note) => note.scope === noteScope(user));
  const text = dict.reports;
  const monthName = formatMonth(month, dict.brand.dateLocale);

  const groupLabel = (split: Split | null, row: CountRow) =>
    split === "stage"
      ? dict.values.stage[row.label as Stage]
      : split === "vertical"
        ? dict.values.vertical[row.label as Vertical]
        : split === "cohort"
          ? row.label
          : text.total;
  const table = (split: Split | null, caption: string, header: string, rows: ReadonlyArray<CountRow>) => {
    const columns: ReadonlyArray<TableColumn<CountRow>> = [
      { key: "group", header, isRowHeader: true, render: (row) => (split ? groupLabel(split, row) : dict.startups.showAll) },
      ...MEASURE_KEYS.map((key) => ({
        key,
        header: text[key],
        numeric: true,
        render: (row: CountRow) => (
          <AppLink
            href={`/reports/list?month=${month}&count=${key}${split ? `&by=${split}&value=${encodeURIComponent(row.id)}` : ""}`}
            aria-label={`${text[key]}, ${groupLabel(split, row)}: ${row[key]}`}
          >
            {row[key]}
          </AppLink>
        ),
      })),
    ];
    return (
      <Panel key={split ?? "total"} id={split ?? "total"} title={caption} about={dict.panels.counts}>
        <DataTable
          id={`counts-${split ?? "total"}`}
          caption={caption}
          captionHidden
          columns={columns}
          rows={rows}
          getRowKey={(row) => row.id}
        />
      </Panel>
    );
  };
  const splitTitle: Record<Split, string> = {
    cohort: text.byCohort,
    stage: text.byStage,
    vertical: text.byVertical,
  };
  const isEmpty = counts.cohort.length === 0;

  return (
    <AppShell page={page} title={fill(text.monthTitle, { month: monthName })}>
      <div className="title-row">
        <h1>{fill(text.monthTitle, { month: monthName })}</h1>
        <nav aria-label={text.title} className="row-wrap">
          <ButtonLink href={`/reports?month=${shiftMonth(month, -1)}`} variant="ghost">
            {text.earlier}
          </ButtonLink>
          <ButtonLink href={`/reports?month=${shiftMonth(month, 1)}`} variant="ghost">
            {text.later}
          </ButtonLink>
        </nav>
      </div>
      <Panel id="how" title={dict.panels.reportIntroTitle} about={text.note} showAbout>
        <p className="print-only">
          {fill(user.role === "admin" ? text.madeForAll : text.madeForOwn, {
            name: user.fullName,
            date: formatIstDate(new Date(), dict.brand.dateLocale),
          })}
        </p>
        <PrintButton label={text.print} failedText={dict.errors.noAnswer} />
      </Panel>
      <Panel id="notes" title={text.notesTitle} about={dict.panels.reportNotes}>
        {notes.length === 0 ? <p className="muted-text">{text.notesEmpty}</p> : null}
        {notes.map((note) => (
          <div key={note.scope} className={`stack-4 ${styles.card}`}>
            <p className={styles.userText}>{note.body}</p>
            <p className="muted-text">
              {fill(text.noteBy, { name: note.author, date: formatIstDate(note.updatedAt, dict.brand.dateLocale) })}
            </p>
          </div>
        ))}
        <div className="screen-only">
          <Disclosure summary={ownNote ? text.noteChange : text.noteWrite}>
            <ApiForm
              key={month}
              action="/api/reports/note"
              values={{ month }}
              submitLabel={text.noteSave}
              failedText={dict.errors.notSaved}
            >
              <TextAreaField
                id="body"
                name="body"
                label={text.noteLabel}
                hint={user.role === "admin" ? text.noteHintAdmin : text.noteHintManager}
                rows={6}
                maxLength={5000}
                defaultValue={ownNote?.body ?? ""}
              />
            </ApiForm>
          </Disclosure>
        </div>
      </Panel>
      {isEmpty ? (
        <EmptyState title={fill(text.emptyTitle, { month: monthName })} body={text.emptyBody} />
      ) : (
        <>
          {table(null, text.total, dict.sessions.title, counts.total)}
          {SPLIT_KEYS.map((split) => table(split, splitTitle[split], dict.startups[split], counts[split]))}
        </>
      )}
    </AppShell>
  );
}
