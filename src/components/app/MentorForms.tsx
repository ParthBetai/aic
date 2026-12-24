import { ApiForm } from "@/components/app/ApiForm";
import { CheckboxField, TextField } from "@/components/ui/Field";
import { SelectField } from "@/components/ui/SelectField";
import styles from "@/components/ui/ui.module.css";
import type { MentorRow } from "@/features/mentoring/repo";
import { VERTICALS } from "@/features/startups/schemas";
import type { Dictionary } from "@/i18n/en";

/** Mentors fill these in for themselves. An admin does it for the mentor named in `forMentor`. */
interface MentorFormProps {
  dict: Dictionary;
  forMentor?: string;
}

export function ProfileForm({ mentor, dict, forMentor }: MentorFormProps & { mentor: MentorRow | null }) {
  const text = dict.mentors;
  return (
    <ApiForm
      action="/api/mentor-profile"
      values={forMentor ? { mentorId: forMentor } : {}}
      submitLabel={dict.page.saveChanges}
      failedText={dict.errors.notSaved}
      variant="secondary"
    >
      <TextField
        id="headline"
        name="headline"
        label={forMentor ? text.headlineStaff : text.headline}
        maxLength={160}
        defaultValue={mentor?.headline}
      />
      <TextField
        id="expertise"
        name="expertise"
        label={text.expertise}
        hint={text.expertiseHint}
        maxLength={500}
        defaultValue={mentor?.expertise.join(", ")}
      />
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>{text.verticals}</legend>
        {VERTICALS.map((vertical, index) => (
          <CheckboxField
            key={vertical}
            id={`vertical-${index}`}
            name="verticals[]"
            value={vertical}
            label={dict.values.vertical[vertical]}
            defaultChecked={mentor?.verticals.includes(vertical) ?? false}
          />
        ))}
      </fieldset>
    </ApiForm>
  );
}

export function AddTimeForm({ dict, forMentor }: MentorFormProps) {
  const text = dict.mentors;
  const required = { required: true, requiredText: dict.common.required };
  return (
    <ApiForm
      action="/api/availability"
      values={forMentor ? { mentorId: forMentor } : {}}
      submitLabel={text.addTime}
      failedText={dict.errors.notSaved}
      variant={forMentor ? "secondary" : "primary"}
      reset
    >
      <SelectField
        id="kind"
        name="kind"
        label={text.repeats}
        options={[
          { value: "recurring", label: text.repeatsWeekly },
          { value: "available_override", label: text.repeatsOnce },
          { value: "unavailable_override", label: text.repeatsNot },
        ]}
      />
      <TextField id="date" name="date" type="date" label={dict.page.dateLabel} hint={text.dateHint} {...required} />
      <div className={styles.formGrid}>
        <TextField id="from" name="from" type="time" label={text.from} {...required} />
        <TextField id="to" name="to" type="time" label={text.to} {...required} />
      </div>
    </ApiForm>
  );
}
