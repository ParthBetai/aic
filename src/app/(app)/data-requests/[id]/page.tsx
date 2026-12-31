import { notFound } from "next/navigation";
import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { DownloadButton } from "@/components/app/DownloadButton";
import { AppLink } from "@/components/ui/AppLink";
import { TextAreaField } from "@/components/ui/Field";
import { Initials } from "@/components/ui/Initials";
import { Panel } from "@/components/ui/Panel";
import records from "@/components/app/records.module.css";
import styles from "@/components/ui/ui.module.css";
import { isUuid, requirePage } from "@/features/auth/guard";
import { getDataRequest } from "@/features/privacy/repo";
import { fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatIstDate } from "@/lib/format";

export default async function DataRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await requirePage({ roles: ["admin"] });
  const { id } = await params;
  const { user, dict } = page;
  const text = dict.privacy;
  const request = isUuid(id) ? await withUserDb(user.id, (client) => getDataRequest(client, id)) : null;
  if (!request) notFound();
  const day = (date: Date | string) => formatIstDate(date, dict.brand.dateLocale);
  const answerField = (status: string) => (
    <TextAreaField
      id={`answer-${status}`}
      name="answer"
      label={status === "completed" ? text.answerLabel : text.reasonLabel}
      hint={text.answerHint}
      rows={3}
      maxLength={2000}
      required
      requiredText={dict.common.required}
    />
  );
  const send = { action: `/api/data-requests/${id}`, failedText: dict.errors.notSaved };

  return (
    <AppShell page={page} title={text.types[request.type]} back={{ href: "/data-requests", label: text.backToQueue }}>
      <Panel id="asked" title={dict.panels.dataRequestTitle} about={dict.panels.dataRequest}>
        <div className="person">
          <Initials name={request.personName} />
          <div>
            <p>
              <AppLink href={`/people/${request.personId}`}>{request.personName}</AppLink>
            </p>
            <p className="muted-text">
              {dict.roles[request.personRole]}
              {dict.brand.stop} {fill(text.askedAndDue, { asked: day(request.createdAt), due: day(request.dueOn) })}
            </p>
          </div>
        </div>
        <p className="quote">{request.detail}</p>
      </Panel>
      {request.closedAt ? (
        <Panel
          id="answer"
          title={fill(request.status === "completed" ? text.doneOn : text.refusedOn, { date: day(request.closedAt) })}
          about={dict.panels.answer}
        >
          <p className={styles.userText}>{request.answer}</p>
        </Panel>
      ) : (
        <div className="split">
          <Panel id="steps" title={text.steps} about={dict.panels.doThese}>
            <ol className={records.steps}>
              {text.stepsFor[request.type].map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            {request.type === "export" ? (
              <DownloadButton url={`/api/people/${request.personId}/export`} label={text.downloadFor} failedText={dict.errors.noAnswer} />
            ) : (
              <p>
                <AppLink href={`/people/${request.personId}`}>{text.openAccount}</AppLink>
              </p>
            )}
          </Panel>
          <div className="split-side">
            {request.type === "delete" ? null : (
              <Panel id="finish" title={text.finish} about={dict.panels.finish}>
                <ApiForm {...send} values={{ status: "completed" }} submitLabel={text.markDone}>
                  {answerField("completed")}
                </ApiForm>
              </Panel>
            )}
            <Panel id="refuse" title={text.refuse} about={dict.panels.refuse}>
              <ApiForm {...send} values={{ status: "rejected" }} submitLabel={text.refuseButton} variant="danger">
                {answerField("rejected")}
              </ApiForm>
            </Panel>
          </div>
        </div>
      )}
    </AppShell>
  );
}
