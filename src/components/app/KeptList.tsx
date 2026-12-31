import records from "@/components/app/records.module.css";
import { APP_CONFIG } from "@/config/app";
import type { KeptUntil } from "@/features/people/repo";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { formatIstDate } from "@/lib/format";

/** What stays after an account closes, why, and until when. */
export function KeptList({ kept, dict }: { kept: KeptUntil; dict: Dictionary }) {
  const text = dict.privacy;
  const day = (date: Date) => formatIstDate(date, dict.brand.dateLocale);
  return (
    <div className="stack-24">
      <ul className={records.lines}>
        <li>{fill(text.keptAccount, { date: day(kept.account) })}</li>
        {kept.records ? <li>{fill(text.keptRecords, { date: day(kept.records) })}</li> : null}
        <li>{fill(text.keptConsents, { date: day(kept.consents) })}</li>
        <li>{fill(text.keptSignIns, { date: day(kept.signIns) })}</li>
      </ul>
      <p className="muted-text">{fill(text.keptWhy, { why: APP_CONFIG.keepReasonPlaceholder })}</p>
    </div>
  );
}
