"use client";

import { useState, type ReactNode } from "react";
import lists from "@/components/app/lists.module.css";
import { AppLink } from "@/components/ui/AppLink";
import { Button } from "@/components/ui/Button";
import { Initials } from "@/components/ui/Initials";
import { SessionCount, unitOf } from "@/components/ui/SessionCount";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
import { Disclosure } from "@/components/ui/Disclosure";
import { EmptyState } from "@/components/ui/EmptyState";
import { TextField } from "@/components/ui/Field";
import { Panel } from "@/components/ui/Panel";
import { SelectField, type SelectOption } from "@/components/ui/SelectField";
import styles from "@/components/ui/ui.module.css";
import type { StartupRow } from "@/features/startups/repo";
import { fill } from "@/i18n/fill";
import type { Dictionary } from "@/i18n/en";
import { useDeviceValue, writeDevice } from "@/lib/device-store";

export interface StartupListRow extends StartupRow {
  sessionsThisMonth: number;
  nextSession: string | null;
}

interface Filters {
  search: string;
  cohort: string;
  stage: string;
  vertical: string;
}
const NONE: Filters = { search: "", cohort: "", stage: "", vertical: "" };

export interface StartupListProps {
  userId: string;
  /** What the list is for, in a sentence. */
  about: string;
  month: string;
  rows: ReadonlyArray<StartupListRow>;
  labels: Dictionary["startups"];
  values: Pick<Dictionary["values"], "stage" | "vertical">;
  allLabel: string;
  /** What an admin can do with the whole list. */
  actions: ReactNode;
}

export function StartupList({ userId, about, month, rows, labels, values, allLabel, actions }: StartupListProps) {
  // Kept on the device, never in the address, because a search can be a name.
  const key = `aic-startup-filters:${userId}`;
  const filters: Filters = { ...NONE, ...(JSON.parse(useDeviceValue(key) ?? "{}") as Partial<Filters>) };
  const set = (patch: Partial<Filters>) => writeDevice(key, JSON.stringify({ ...filters, ...patch }));
  const isShortened = Object.values(filters).some(Boolean);
  // Once something was chosen there it stays open. Otherwise it would fold away under the hand that chooses "All" again.
  const [isUnfolded, setIsUnfolded] = useState(false);
  if (!isUnfolded && (filters.cohort || filters.stage || filters.vertical)) setIsUnfolded(true);

  const shown = rows.filter(
    (row) =>
      row.name.toLowerCase().includes(filters.search.trim().toLowerCase()) &&
      (!filters.cohort || row.cohortId === filters.cohort) &&
      (!filters.stage || row.stage === filters.stage) &&
      (!filters.vertical || row.vertical === filters.vertical)
  );

  const withAll = (options: SelectOption[]) => [{ value: "", label: allLabel }, ...options];
  const cohorts = [...new Map(rows.map((row) => [row.cohortId, row.cohortName]))]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));

  const columns: ReadonlyArray<TableColumn<StartupListRow>> = [
    {
      key: "name",
      header: labels.startup,
      isRowHeader: true,
      width: 710,
      render: (row) => (
        <div className="person">
          <Initials name={row.name} kind="startup" />
          <div>
            <AppLink href={`/startups/${row.id}`}>{row.name}</AppLink>
            <p className="muted-text">
              {values.stage[row.stage]}, {values.vertical[row.vertical]}, {row.cohortName}
            </p>
          </div>
        </div>
      ),
    },
    { key: "next", header: labels.nextSession, nowrap: true, width: 260, render: (row) => row.nextSession ?? labels.noneYet },
    {
      key: "count",
      header: labels.sessionsThisMonth,
      numeric: true,
      render: (row) => (
        <AppLink
          href={`/reports/list?month=${month}&count=planned&by=startup&value=${row.id}`}
          aria-label={`${labels.sessionsThisMonth}, ${row.name}: ${unitOf(row.sessionsThisMonth, labels.unit)}`}
        >
          <SessionCount n={row.sessionsThisMonth} unit={labels.unit} />
        </AppLink>
      ),
    },
  ];

  return (
    <Panel id="list" title={labels.caption} about={about} hideTitle>
      <div className={`screen-only ${lists.tools}`}>
        <div className={styles.search}>
          <TextField
            id="startup-search"
            type="search"
            label={labels.searchLabel}
            value={filters.search}
            onChange={(event) => set({ search: event.target.value })}
          />
        </div>
        <Disclosure summary={labels.moreFilters} open={isUnfolded}>
          <div className={`${styles.formGrid} ${lists.filters}`}>
            <SelectField
              id="startup-cohort"
              label={labels.cohort}
              options={withAll(cohorts)}
              value={filters.cohort}
              onChange={(event) => set({ cohort: event.target.value })}
            />
            <SelectField
              id="startup-stage"
              label={labels.stage}
              options={withAll(Object.entries(values.stage).map(([value, label]) => ({ value, label })))}
              value={filters.stage}
              onChange={(event) => set({ stage: event.target.value })}
            />
            <SelectField
              id="startup-vertical"
              label={labels.vertical}
              options={withAll(Object.entries(values.vertical).map(([value, label]) => ({ value, label })))}
              value={filters.vertical}
              onChange={(event) => set({ vertical: event.target.value })}
            />
          </div>
        </Disclosure>
        {actions}
        <div className={`row-wrap ${lists.shown}`}>
          <p role="status">{isShortened ? fill(labels.showing, { shown: shown.length, total: rows.length }) : null}</p>
          {isShortened ? (
            <Button variant="ghost" onClick={() => writeDevice(key, null)}>
              {labels.clearFilters}
            </Button>
          ) : null}
        </div>
      </div>
      {shown.length > 0 ? (
        <DataTable id="startups" caption={labels.caption} captionHidden columns={columns} rows={shown} getRowKey={(row) => row.id} />
      ) : (
        <EmptyState title={labels.noMatchTitle} body={labels.noMatchBody} />
      )}
    </Panel>
  );
}
