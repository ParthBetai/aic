import records from "@/components/app/records.module.css";
import { TodayActions } from "@/components/app/TodayActions";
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
  empty = dict.mentors.timesEmptyStaff,
}: {
  slots: ReadonlyArray<SlotRow>;
  dict: Dictionary;
  editable: boolean;
  /** What to say when there are none. */
  empty?: string;
}) {
  if (slots.length === 0) {
    return <p>{empty}</p>;
  }
  return (
    <ul className={`plain-list ${records.rows}`} aria-label={dict.mentors.timesCaption}>
      {slots.map((slot) => {
        const when = `${slotDay(slot, dict)}, ${clock(slot.start, dict)} - ${clock(slot.end, dict)}`;
        return (
          <li key={slot.id} className="action-row">
            <span>{when}</span>
            {editable ? (
              <TodayActions
                actions={[
                  { label: dict.mentors.remove, url: `/api/availability/${slot.id}/remove`, body: {}, done: dict.mentors.removed },
                ]}
                about={when}
                undoLabel={dict.common.undo}
                failedText={dict.errors.noAnswer}
                mainFirst={false}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
