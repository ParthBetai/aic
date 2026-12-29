import { AppLink } from "@/components/ui/AppLink";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import { Tag, type TagTone } from "@/components/ui/Tag";
import type { Outcome, SessionRow } from "@/features/sessions/repo";
import type { Dictionary } from "@/i18n/en";
import { formatIstDateTime } from "@/lib/format";

export const TONE: Record<Outcome, TagTone> = {
  held: "active",
  missed: "neutral",
  to_come: "neutral",
  needs_update: "attention",
  cancelled: "neutral",
};

export function OutcomeTag({ outcome, dict }: { outcome: Outcome; dict: Dictionary }) {
  return <Tag tone={TONE[outcome]}>{dict.values.outcome[outcome]}</Tag>;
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
      render: (row) => <AppLink href={`/sessions/${row.id}`}>{row.title}</AppLink>,
    },
    { key: "when", header: text.when, render: (row) => formatIstDateTime(row.startsAt, dict.brand.dateLocale) },
    { key: "startup", header: dict.startups.startup, render: (row) => row.startupName },
    { key: "mentor", header: text.mentor, render: (row) => row.mentorName ?? dict.page.formerMentor },
    {
      key: "status",
      header: dict.common.status,
      render: (row) =>
        row.suggestedStartsAt ? (
          <Tag tone="attention">{text.timeSuggested}</Tag>
        ) : (
          <OutcomeTag outcome={row.outcome} dict={dict} />
        ),
    },
  ];
  return (
    <DataTable
      id={id}
      caption={caption}
      captionHidden={captionHidden}
      columns={columns}
      rows={rows}
      getRowKey={(row) => row.id}
    />
  );
}
