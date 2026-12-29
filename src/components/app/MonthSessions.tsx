"use client";

import { AppLink } from "@/components/ui/AppLink";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import { RoundButton } from "@/components/ui/Round";
import { Tag, type TagTone } from "@/components/ui/Tag";
import { fill } from "@/i18n/fill";
import { useStars } from "@/lib/stars";

const SHOWN = 6;

export interface MonthSession {
  id: string;
  title: string;
  status: string;
  tone: TagTone;
  starts: string;
  ends: string;
  mentor: string;
}

export interface MonthSessionsProps {
  userId: string;
  caption: string;
  rows: ReadonlyArray<MonthSession>;
  labels: { star: string; session: string; status: string; starts: string; ends: string; mentor: string };
}

/** The newest few, with the starred ones first. */
export function MonthSessions({ userId, caption, rows, labels }: MonthSessionsProps) {
  const { stars, toggle } = useStars(userId);
  const shown = [...rows].sort((a, b) => Number(stars.includes(b.id)) - Number(stars.includes(a.id))).slice(0, SHOWN);
  const columns: ReadonlyArray<TableColumn<MonthSession>> = [
    {
      key: "session",
      header: labels.session,
      isRowHeader: true,
      render: (row) => <AppLink href={`/sessions/${row.id}`}>{row.title}</AppLink>,
    },
    { key: "status", header: labels.status, render: (row) => <Tag tone={row.tone}>{row.status}</Tag> },
    { key: "starts", header: labels.starts, nowrap: true, render: (row) => row.starts },
    { key: "ends", header: labels.ends, nowrap: true, render: (row) => row.ends },
    { key: "mentor", header: labels.mentor, render: (row) => row.mentor },
  ];
  return (
    <DataTable
      id="month-sessions"
      caption={caption}
      captionHidden
      columns={columns}
      rows={shown}
      getRowKey={(row) => row.id}
      lead={(row) => (
        <RoundButton
          icon="star"
          label={fill(labels.star, { title: row.title })}
          aria-pressed={stars.includes(row.id)}
          onClick={() => toggle(row.id)}
        />
      )}
    />
  );
}
