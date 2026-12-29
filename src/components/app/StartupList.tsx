"use client";

import { useEffect } from "react";
import { AppLink } from "@/components/ui/AppLink";
import { Button } from "@/components/ui/Button";
import { DataTable, type TableColumn } from "@/components/ui/DataTable";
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
}

export function StartupList({ userId, about, month, rows, labels, values, allLabel }: StartupListProps) {
  // Kept on the device, never in the address, because a search can be a name.
  const key = `aic-startup-filters:${userId}`;
  const filters: Filters = { ...NONE, ...(JSON.parse(useDeviceValue(key) ?? "{}") as Partial<Filters>) };
  const set = (patch: Partial<Filters>) => writeDevice(key, JSON.stringify({ ...filters, ...patch }));

  // The search button at the top leads here, and people expect to type at once.
  useEffect(() => {
    if (window.location.hash === "#startup-search") document.getElementById("startup-search")?.focus();
  }, []);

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
      render: (row) => <AppLink href={`/startups/${row.id}`}>{row.name}</AppLink>,
    },
    { key: "cohort", header: labels.cohort, render: (row) => row.cohortName },
    { key: "stage", header: labels.stage, render: (row) => values.stage[row.stage] },
    { key: "vertical", header: labels.vertical, render: (row) => values.vertical[row.vertical] },
    { key: "next", header: labels.nextSession, render: (row) => row.nextSession ?? labels.noneYet },
    {
      key: "count",
      header: labels.sessionsThisMonth,
      numeric: true,
      render: (row) => (
        <AppLink
          href={`/reports/list?month=${month}&count=planned&by=startup&value=${row.id}`}
          aria-label={`${labels.sessionsThisMonth}, ${row.name}: ${row.sessionsThisMonth}`}
        >
          {row.sessionsThisMonth}
        </AppLink>
      ),
    },
  ];

  return (
    <Panel id="list" title={labels.caption} about={about}>
      <div className={styles.formGrid}>
        <TextField
          id="startup-search"
          type="search"
          label={labels.searchLabel}
          value={filters.search}
          onChange={(event) => set({ search: event.target.value })}
        />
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
      <div className="row-wrap">
        <p role="status">{fill(labels.showing, { shown: shown.length, total: rows.length })}</p>
        {Object.values(filters).some(Boolean) ? (
          <Button variant="ghost" onClick={() => writeDevice(key, null)}>
            {labels.clearFilters}
          </Button>
        ) : null}
      </div>
      {shown.length > 0 ? (
        <DataTable id="startups" caption={labels.caption} captionHidden columns={columns} rows={shown} getRowKey={(row) => row.id} />
      ) : (
        <div className={styles.card}>
          <h2>{labels.noMatchTitle}</h2>
          <p>{labels.noMatchBody}</p>
        </div>
      )}
    </Panel>
  );
}
