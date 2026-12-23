import { notFound } from "next/navigation";
import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { DownloadButton } from "@/components/app/DownloadButton";
import { AppLink } from "@/components/ui/AppLink";
import { TextAreaField } from "@/components/ui/Field";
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
    <AppShell page={page} title={text.types[request.type]} active={null} returnTo={`/data-requests/${id}`}>
      <div className={`stack-12 ${styles.userText}`}>
        <p>
          <AppLink href="/data-requests">{text.backToQueue}</AppLink>
        </p>
        <h1>{text.types[request.type]}</h1>
        <p>
          <AppLink href={`/people/${request.personId}`}>{request.personName}</AppLink> ({dict.roles[request.personRole]}).{" "}
          {fill(text.askedAndDue, { asked: day(request.createdAt), due: day(request.dueOn) })}
        </p>
        <p className={styles.quote}>{request.detail}</p>
      </div>
      {request.closedAt ? (
        <section className="stack-8">
          <h2>{fill(request.status === "completed" ? text.doneOn : text.refusedOn, { date: day(request.closedAt) })}</h2>
          <p className={styles.userText}>{request.answer}</p>
        </section>
      ) : (
        <>
          <section className="stack-12" aria-labelledby="steps-heading">
            <h2 id="steps-heading">{text.steps}</h2>
            <ol className="stack-8">
              {text.stepsFor[request.type].map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            {request.type === "export" ? (
              <DownloadButton url={`/api/people/${request.personId}/export`} label={text.downloadFor} failedText={dict.errors.notSaved} />
            ) : (
              <p>
                <AppLink href={`/people/${request.personId}`}>{text.openAccount}</AppLink>
              </p>
            )}
          </section>
          {request.type === "delete" ? null : (
            <section className={`stack-12 ${styles.narrow}`}>
              <h2>{text.finish}</h2>
              <ApiForm {...send} values={{ status: "completed" }} submitLabel={text.markDone}>
                {answerField("completed")}
              </ApiForm>
            </section>
          )}
          <section className={`stack-12 ${styles.narrow}`}>
            <h2>{text.refuse}</h2>
            <ApiForm {...send} values={{ status: "rejected" }} submitLabel={text.refuseButton} variant="danger">
              {answerField("rejected")}
            </ApiForm>
          </section>
        </>
      )}
    </AppShell>
  );
}
