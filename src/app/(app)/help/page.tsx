import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { TextAreaField } from "@/components/ui/Field";
import { SelectField } from "@/components/ui/SelectField";
import { Panel } from "@/components/ui/Panel";
import styles from "@/components/ui/ui.module.css";
import { requirePage } from "@/features/auth/guard";
import { listRequests, type RequestRow } from "@/features/requests/repo";
import { listStartups } from "@/features/startups/repo";
import type { Dictionary } from "@/i18n/en";
import { fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatIstDate } from "@/lib/format";

/** A founder hears a mentor's name only once that mentor has accepted. */
function progress(request: RequestRow, dict: Dictionary): string {
  const text = dict.requests.forFounder;
  return fill(text[request.state], { name: request.mentorName ?? dict.page.formerMentor, reason: request.declineReason ?? "" });
}

export default async function HelpPage() {
  const page = await requirePage({ roles: ["founder"] });
  const { dict, user } = page;
  const text = dict.requests;
  const { startups, requests } = await withUserDb(user.id, async (client) => ({
    startups: await listStartups(client),
    requests: await listRequests(client),
  }));

  return (
    <AppShell page={page} title={text.askTitle}>
      <div className="title-row">
        <h1>{text.askTitle}</h1>
      </div>
      <div className="pair">
        <Panel id="ask" title={dict.panels.askHelpTitle} about={dict.panels.askHelp} hideTitle>
          {startups.length > 0 ? (
            <ApiForm action="/api/requests" submitLabel={text.askButton} failedText={dict.errors.notSaved} reset>
              {startups.length === 1 ? (
                <input type="hidden" name="startupId" value={startups[0]?.id} />
              ) : (
                <SelectField
                  id="startupId"
                  name="startupId"
                  label={dict.startups.startup}
                  options={startups.map((startup) => ({ value: startup.id, label: startup.name }))}
                />
              )}
              <TextAreaField
                id="need"
                name="need"
                label={text.need}
                hint={text.needHint}
                maxLength={1000}
                required
                requiredText={dict.common.required}
              />
            </ApiForm>
          ) : (
            <p className="muted-text">{dict.startups.emptyBody}</p>
          )}
        </Panel>
        <Panel id="requests" title={text.yours} about={dict.panels.askedBefore}>
          {requests.length > 0 ? (
            <ul className="plain-list">
              {requests.map((request) => (
                <li key={request.id} className="stack-16">
                  <div className={styles.userText}>
                    <h3 className={styles.entryTitle}>{request.need}</h3>
                    <p>{progress(request, dict)}</p>
                    <p className="muted-text">{fill(text.askedOn, { date: formatIstDate(request.createdAt, dict.brand.dateLocale) })}</p>
                  </div>
                  {request.state === "choose" || request.state === "approve" ? (
                    <ApiForm
                      action={`/api/requests/${request.id}/close`}
                      values={{ reason: "" }}
                      submitLabel={text.withdraw}
                      failedText={dict.errors.noAnswer}
                      variant="secondary"
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted-text">{text.none}</p>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
