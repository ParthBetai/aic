import { ApiForm } from "@/components/app/ApiForm";
import styles from "@/components/ui/ui.module.css";
import type { SlotRow } from "@/features/mentoring/repo";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { formatIstDate, formatIstTime } from "@/lib/format";

const clock = (time: string, dict: Dictionary) => formatIstTime(`2000-01-01T${time}:00+05:30`, dict.brand.dateLocale);

function slotDay(slot: SlotRow, dict: Dictionary): string {
  if (slot.kind === "recurring") {
    const day = dict.values.weekday[String(slot.weekday) as keyof Dictionary["values"]["weekday"]];
    return fill(dict.mentors.everyWeek, { day });
  }
  const date = formatIstDate(slot.date ?? "", dict.brand.dateLocale);
  return fill(slot.kind === "available_override" ? dict.mentors.onDate : dict.mentors.notOnDate, { date });
}

export function AvailabilityList({
  slots,
  dict,
  editable,
}: {
  slots: ReadonlyArray<SlotRow>;
  dict: Dictionary;
  editable: boolean;
}) {
  if (slots.length === 0) {
    return <p>{editable ? dict.mentors.timesEmpty : dict.mentors.timesEmptyStaff}</p>;
  }
  return (
    <ul className={styles.plainList} aria-label={dict.mentors.timesCaption}>
      {slots.map((slot) => (
        <li key={slot.id} className={styles.actionRow}>
          <span>
            {slotDay(slot, dict)}, {clock(slot.start, dict)} - {clock(slot.end, dict)}
          </span>
          {editable ? (
            <ApiForm
              action={`/api/availability/${slot.id}/remove`}
              submitLabel={dict.mentors.remove}
              failedText={dict.errors.notSaved}
              variant="secondary"
            />
          ) : null}
        </li>
      ))}
    </ul>
  );
}
