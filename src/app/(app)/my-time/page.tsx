import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { AvailabilityList } from "@/components/app/AvailabilityList";
import { CheckboxField, TextField } from "@/components/ui/Field";
import { SelectField } from "@/components/ui/SelectField";
import styles from "@/components/ui/ui.module.css";
import { requirePage } from "@/features/auth/guard";
import { getMentor, listAvailability } from "@/features/mentoring/repo";
import { VERTICALS } from "@/features/startups/schemas";
import { withUserDb } from "@/lib/db";

export default async function MyTimePage() {
  const page = await requirePage({ roles: ["mentor"] });
  const { dict, user } = page;
  const { mentor, slots } = await withUserDb(user.id, async (client) => ({
    mentor: await getMentor(client, user.id),
    slots: await listAvailability(client, user.id),
  }));
  const text = dict.mentors;
  const required = { required: true, requiredText: dict.common.required };

  return (
    <AppShell page={page} title={text.myTimeTitle} active="myTime" returnTo="/my-time">
      <div className="stack-12">
        <h1>{text.myTimeTitle}</h1>
        <p>{text.myTimeIntro}</p>
      </div>

      <section className={`stack-16 ${styles.narrow}`} aria-labelledby="times-heading">
        <h2 id="times-heading">{text.times}</h2>
        <AvailabilityList slots={slots} dict={dict} editable />
        <ApiForm action="/api/availability" submitLabel={text.addTime} failedText={dict.errors.notSaved} reset>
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
      </section>

      <section className={`stack-16 ${styles.narrow}`} aria-labelledby="profile-heading">
        <h2 id="profile-heading">{text.profileTitle}</h2>
        <ApiForm
          action="/api/mentor-profile"
          submitLabel={dict.page.saveChanges}
          failedText={dict.errors.notSaved}
          variant="secondary"
        >
          <TextField
            id="headline"
            name="headline"
            label={text.headline}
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
      </section>
    </AppShell>
  );
}
