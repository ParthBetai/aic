import { ApiForm } from "@/components/app/ApiForm";
import styles from "@/components/ui/ui.module.css";
import type { SessionUser } from "@/features/auth/types";
import type { ActionRow } from "@/features/sessions/repo";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { formatIstDate } from "@/lib/format";

export function ActionList({
  actions,
  user,
  dict,
}: {
  actions: ReadonlyArray<ActionRow>;
  user: SessionUser;
  dict: Dictionary;
}) {
  return (
    <ul className={styles.plainList}>
      {actions.map((action) => (
        <li key={action.id} className={styles.actionRow}>
          <div className={styles.userText}>
            <p className={action.done ? styles.actionDone : undefined}>{action.action}</p>
            <p className="muted-text">
              {fill(dict.room.dueBy, {
                name: action.ownerName ?? dict.page.formerMentor,
                date: formatIstDate(action.dueOn, dict.brand.dateLocale),
              })}
              {action.done ? `. ${dict.room.done}` : null}
            </p>
          </div>
          {user.role !== "founder" || action.ownerId === user.id ? (
            <ApiForm
              action={`/api/actions/${action.id}`}
              values={{ done: !action.done }}
              submitLabel={action.done ? dict.room.markNotDone : dict.room.markDone}
              failedText={dict.errors.notSaved}
              variant="secondary"
            />
          ) : null}
        </li>
      ))}
    </ul>
  );
}
