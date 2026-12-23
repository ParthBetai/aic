import { TextAreaField, TextField } from "@/components/ui/Field";
import { SelectField, type SelectOption } from "@/components/ui/SelectField";
import type { UserRole } from "@/features/auth/types";
import type { CohortRow, PersonOption, StartupRow } from "@/features/startups/repo";
import type { Dictionary } from "@/i18n/en";

export const toOptions = (labels: Record<string, string>): SelectOption[] =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

export interface StartupFieldsProps {
  role: UserRole;
  dict: Dictionary;
  startup: StartupRow | null;
  cohorts: ReadonlyArray<CohortRow>;
  managers: ReadonlyArray<PersonOption>;
}

export function StartupFields({ role, dict, startup, cohorts, managers }: StartupFieldsProps) {
  const labels = dict.startups;
  const requiredText = dict.common.required;
  return (
    <>
      {role === "founder" ? null : (
        <TextField
          id="name"
          name="name"
          label={labels.name}
          maxLength={120}
          defaultValue={startup?.name}
          required
          requiredText={requiredText}
        />
      )}
      <TextAreaField
        id="synopsis"
        name="synopsis"
        label={labels.synopsis}
        hint={labels.synopsisHint}
        maxLength={280}
        defaultValue={startup?.synopsis}
      />
      <SelectField
        id="productStatus"
        name="productStatus"
        label={labels.productStatus}
        options={toOptions(dict.values.productStatus)}
        defaultValue={startup?.productStatus}
      />
      {role === "founder" ? null : (
        <>
          <SelectField
            id="cohortId"
            name="cohortId"
            label={labels.cohort}
            options={cohorts.map((cohort) => ({ value: cohort.id, label: cohort.name }))}
            defaultValue={startup?.cohortId}
          />
          <SelectField
            id="stage"
            name="stage"
            label={labels.stage}
            options={toOptions(dict.values.stage)}
            defaultValue={startup?.stage}
          />
          <SelectField
            id="vertical"
            name="vertical"
            label={labels.vertical}
            options={toOptions(dict.values.vertical)}
            defaultValue={startup?.vertical}
          />
          {startup ? (
            <SelectField
              id="status"
              name="status"
              label={labels.status}
              options={toOptions(dict.values.startupStatus)}
              defaultValue={startup.status}
            />
          ) : null}
        </>
      )}
      {role === "admin" ? (
        <SelectField
          id="managerId"
          name="managerId"
          label={labels.manager}
          options={[
            { value: "", label: labels.noManager },
            ...managers.map((manager) => ({ value: manager.id, label: manager.name })),
          ]}
          defaultValue={startup?.managerId ?? ""}
        />
      ) : null}
    </>
  );
}
