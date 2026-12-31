import lists from "@/components/app/lists.module.css";
import { AppLink } from "@/components/ui/AppLink";
import { Initials } from "@/components/ui/Initials";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import { Tag } from "@/components/ui/Tag";
import type { UserRole } from "@/features/auth/types";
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
  /** Who reads it: a founder looks for the mentor, everyone else for the startup, and a mentor knows their own name. */
  role: UserRole;
  dict: Dictionary;
}

export function SessionTable({ id, caption, captionHidden = false, rows, role, dict }: SessionTableProps) {
  const text = dict.sessions;
  const whenOf = (row: SessionRow) => formatIstDateTime(row.startsAt, dict.brand.dateLocale);
  const columns: ReadonlyArray<TableColumn<SessionRow>> = [
    {
      key: "title",
      header: text.session,
      isRowHeader: true,
      width: 710,
      render: (row) => {
        const mentor = row.mentorName ?? dict.page.formerMentor;
        const names = role === "mentor" ? [row.startupName] : role === "founder" ? [mentor, row.startupName] : [row.startupName, mentor];
        return (
          <div className="person">
            {role === "founder" && row.mentorName ? <Initials name={mentor} /> : <Initials name={row.startupName} kind="startup" />}
            <div>
              <AppLink href={`/sessions/${row.id}`}>{row.title}</AppLink>
              <p className="muted-text">
                {names.join(", ")}
                <span className={lists.narrowOnly}>
                  , <span>{whenOf(row)}</span>
                </span>
              </p>
            </div>
          </div>
        );
      },
    },
    { key: "when", header: text.when, nowrap: true, wideOnly: true, width: 260, render: whenOf },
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
