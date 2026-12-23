import { TextAreaField, TextField } from "@/components/ui/Field";
import { SelectField } from "@/components/ui/SelectField";
import { toOptions } from "@/components/app/StartupFields";
import styles from "@/components/ui/ui.module.css";
import type { SessionDetail } from "@/features/sessions/repo";
import type { Dictionary } from "@/i18n/en";
import { istClock, istDay } from "@/lib/format";

export function WhenFields({ dict, startsAt }: { dict: Dictionary; startsAt: Date | null }) {
  const required = { required: true, requiredText: dict.common.required };
  return (
    <div className={styles.formGrid}>
      <TextField
        id="date"
        name="date"
        type="date"
        label={dict.page.dateLabel}
        defaultValue={startsAt ? istDay(startsAt) : undefined}
        {...required}
      />
      <TextField
        id="time"
        name="time"
        type="time"
        label={dict.page.timeLabel}
        defaultValue={startsAt ? istClock(startsAt) : undefined}
        {...required}
      />
    </div>
  );
}

export function DetailFields({ dict, session }: { dict: Dictionary; session: SessionDetail | null }) {
  const text = dict.sessions;
  const required = { required: true, requiredText: dict.common.required };
  return (
    <>
      <div className={styles.formGrid}>
        <TextField
          id="durationMinutes"
          name="durationMinutes"
          type="number"
          min={15}
          max={480}
          label={text.duration}
          defaultValue={session?.durationMinutes ?? 60}
          {...required}
        />
        <SelectField
          id="mode"
          name="mode"
          label={text.mode}
          options={toOptions(dict.values.mode)}
          defaultValue={session?.mode}
        />
      </div>
      <TextField
        id="place"
        name="place"
        label={text.place}
        maxLength={500}
        defaultValue={session?.place}
        {...required}
      />
      <TextAreaField
        id="plan"
        name="plan"
        label={text.plan}
        hint={text.planHint}
        maxLength={5000}
        defaultValue={session?.plan}
      />
    </>
  );
}

export function TitleField({ dict, session }: { dict: Dictionary; session: SessionDetail | null }) {
  return (
    <TextField
      id="title"
      name="title"
      label={dict.sessions.name}
      maxLength={120}
      defaultValue={session?.title}
      required
      requiredText={dict.common.required}
    />
  );
}
