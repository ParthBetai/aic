import styles from "@/components/app/lists.module.css";
import { AppLink } from "@/components/ui/AppLink";
import type { SessionRow } from "@/features/sessions/repo";
import { byDay } from "@/features/today/rules";
import type { Dictionary } from "@/i18n/en";
import { formatIstDay, formatIstTime, istDay } from "@/lib/format";

/** The arc from one point to the next, by the number of days. */
const ARC: Record<number, ReadonlyArray<string>> = {
  2: ["M44 0Q0 50 44 100"],
  3: ["M44 0Q8 50 8 100", "M8 0Q8 50 44 100"],
};

/** Today and the days after it on which something is planned, three at most. */
export function NextSessions({ sessions, dict }: { sessions: ReadonlyArray<SessionRow>; dict: Dictionary }) {
  const locale = dict.brand.dateLocale;
  const today = istDay();
  const days = byDay(sessions);
  return (
    <ul className={styles.days}>
      {days.map(({ day, sessions: own }, index) => {
        const piece = ARC[days.length]?.[index];
        return (
          <li key={day} className={own.length > 0 ? styles.day : `${styles.day} ${styles.free}`}>
            {piece ? (
              <svg className={styles.arc} viewBox="0 0 48 100" preserveAspectRatio="none" aria-hidden="true">
                <path d={piece} vectorEffect="non-scaling-stroke" />
              </svg>
            ) : null}
            <h3>{day === today ? dict.nav.today : formatIstDay(day, locale)}</h3>
            {own.map((session) => (
              <div key={session.id}>
                <AppLink href={`/sessions/${session.id}`}>{session.title}</AppLink>
                <p className="muted-text">
                  {session.startupName}, {session.mentorName ?? dict.page.formerMentor}, {formatIstTime(session.startsAt, locale)}
                </p>
              </div>
            ))}
            {own.length === 0 ? <p className="muted-text">{dict.today.noneToday}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}
