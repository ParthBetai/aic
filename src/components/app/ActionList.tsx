import { Fragment } from "react";
import { ApiForm } from "@/components/app/ApiForm";
import { Disclosure } from "@/components/ui/Disclosure";
import { TextField } from "@/components/ui/Field";
import { Initials } from "@/components/ui/Initials";
import { SelectField } from "@/components/ui/SelectField";
import styles from "@/components/ui/ui.module.css";
import type { SessionUser } from "@/features/auth/types";
import type { ActionRow, Participant } from "@/features/sessions/repo";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { formatIstDate } from "@/lib/format";

export function ActionList({
  actions,
  people,
  user,
  dict,
}: {
  actions: ReadonlyArray<ActionRow>;
  /** Who can own an action in this session. */
  people: ReadonlyArray<Participant>;
  user: SessionUser;
  dict: Dictionary;
}) {
  const text = dict.room;
  const required = { required: true, requiredText: dict.common.required };
  return (
    <ul className="plain-list">
      {actions.map((action) => (
        <li key={action.id} className="person">
          <Initials name={action.ownerName ?? "?"} />
          <div>
            <div className="action-row">
              <div className={styles.userText}>
                <p className={action.done ? "action-done" : undefined}>{action.action}</p>
                <p className="muted-text">
                  {fill(text.dueBy, {
                    name: action.ownerName ?? dict.page.formerPerson,
                    date: formatIstDate(action.dueOn, dict.brand.dateLocale),
                  })}
                  {action.done ? `${dict.brand.stop} ${text.done}` : null}
                </p>
              </div>
              {user.role !== "founder" || action.ownerId === user.id ? (
                <ApiForm
                  variant="secondary"
                  action={`/api/actions/${action.id}`}
                  values={{ done: !action.done }}
                  failedText={dict.errors.noAnswer}
                  submitLabel={action.done ? text.markNotDone : text.markDone}
                  about={action.action}
                />
              ) : null}
            </div>
            {user.role === "founder" || action.done ? null : (
              <Disclosure summary={text.change} about={action.action} isChange>
                <ApiForm
                  action={`/api/actions/${action.id}/details`}
                  submitLabel={dict.page.saveChanges}
                  about={action.action}
                  failedText={dict.errors.notSaved}
                >
                  {/* The key brings in what someone else saved meanwhile, so that an old value is not saved over it. */}
                  <Fragment key={`${action.action}|${action.ownerId}|${action.dueOn}`}>
                    <TextField
                      id={`change-action-${action.id}`}
                      name="action"
                      label={dict.wrapUp.whatNext}
                      maxLength={500}
                      defaultValue={action.action}
                      {...required}
                    />
                    <div className={styles.formGrid}>
                      <SelectField
                        id={`change-owner-${action.id}`}
                        name="ownerId"
                        label={text.owner}
                        options={[
                          { value: "", label: dict.page.chooseOne },
                          ...people.map((person) => ({ value: person.id, label: person.name })),
                        ]}
                        defaultValue={people.some((person) => person.id === action.ownerId) ? action.ownerId : ""}
                        {...required}
                      />
                      <TextField
                        id={`change-due-${action.id}`}
                        name="dueOn"
                        type="date"
                        label={text.due}
                        defaultValue={action.dueOn}
                        {...required}
                      />
                    </div>
                  </Fragment>
                </ApiForm>
              </Disclosure>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
