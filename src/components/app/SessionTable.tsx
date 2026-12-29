import { AppLink } from "@/components/ui/AppLink";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import { Tag } from "@/components/ui/Tag";
import type { Outcome, SessionRow } from "@/features/sessions/repo";
import type { Dictionary } from "@/i18n/en";
import { formatIstDateTime } from "@/lib/format";

export function OutcomeTag({ outcome, dict }: { outcome: Outcome; dict: Dictionary }) {
  return <Tag tone={outcome === "needs_update" ? "attention" : "neutral"}>{dict.values.outcome[outcome]}</Tag>;
}

export interface SessionTableProps {
  id: string;
  caption: string;
  captionHidden?: boolean;
  rows: ReadonlyArray<SessionRow>;
  dict: Dictionary;
}

export function SessionTable({ id, caption, captionHidden = false, rows, dict }: SessionTableProps) {
  const text = dict.sessions;
  const columns: ReadonlyArray<TableColumn<SessionRow>> = [
    {
      key: "title",
      header: text.session,
      isRowHeader: true,
      render: (row) => (
        <>
          <AppLink href={`/sessions/${row.id}`}>{row.title}</AppLink>
          <p className="muted-text">
            {row.startupName}, {row.mentorName ?? dict.page.formerMentor}
          </p>
        </>
      ),
    },
    { key: "when", header: text.when, nowrap: true, render: (row) => formatIstDateTime(row.startsAt, dict.brand.dateLocale) },
    {
      key: "status",
      state: true,
      header: dict.common.status,
      render: (row) =>
        row.suggestedStartsAt ? <Tag tone="attention">{text.timeSuggested}</Tag> : <OutcomeTag outcome={row.outcome} dict={dict} />,
    },
  ];
  return <DataTable id={id} caption={caption} captionHidden={captionHidden} columns={columns} rows={rows} getRowKey={(row) => row.id} />;
}
