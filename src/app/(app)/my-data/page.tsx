import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { DownloadButton } from "@/components/app/DownloadButton";
import { KeptList } from "@/components/app/KeptList";
import { AppLink } from "@/components/ui/AppLink";
import { TextAreaField, TextField } from "@/components/ui/Field";
import { SelectField } from "@/components/ui/SelectField";
import { Panel } from "@/components/ui/Panel";
import styles from "@/components/ui/ui.module.css";
import { requirePage } from "@/features/auth/guard";
import { getKeptUntil, getPerson } from "@/features/people/repo";
import { listDataRequests, REQUEST_TYPES } from "@/features/privacy/repo";
import { hasConsent } from "@/features/speech/repo";
import { fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatIstDate } from "@/lib/format";

export default async function MyDataPage() {
  const page = await requirePage();
  const { user, dict } = page;
  const text = dict.privacy;
  const day = (date: Date | string) => formatIstDate(date, dict.brand.dateLocale);
  const { person, kept, requests, uses } = await withUserDb(user.id, async (client) => ({
    person: await getPerson(client, user.id),
    kept: await getKeptUntil(client, user.id),
    requests: await listDataRequests(client, user.id),
    uses: [
      { purpose: "phone_reminders", on: await hasConsent(client, user.id, "phone_reminders") },
      { purpose: "speech_to_text", on: await hasConsent(client, user.id, "speech_to_text") },
    ] as const,
  }));
  if (!person) return null;
  const field = { required: true, requiredText: dict.common.required };

  return (
    <AppShell page={page} title={text.myData}
      lead={
        <>
          <span>{text.intro}</span> <AppLink href="/notice">{text.readNotice}</AppLink>
        </>
      }
      back={{ href: "/me", label: dict.nav.me }}>
      <div className="split">
        <div className="split-main">
          <Panel id="details" title={text.details} about={dict.panels.ownDetails}>
            <dl className="facts">
              <dt>{text.email}</dt>
              <dd className={styles.userText}>{person.email}</dd>
              <dt>{dict.auth.inviteRoleLabel}</dt>
              <dd>{dict.roles[person.role]}</dd>
              <dt>{text.joined}</dt>
              <dd>{day(person.createdAt)}</dd>
              <dt>{text.agreedNotice}</dt>
              <dd>{person.noticeVersion ?? dict.common.none}</dd>
            </dl>
            <ApiForm action="/api/my-data" submitLabel={dict.page.saveChanges} failedText={dict.errors.notSaved}>
              <TextField
                id="fullName"
                name="fullName"
                label={dict.auth.fullNameLabel}
                maxLength={120}
                defaultValue={person.name}
                {...field}
              />
              <TextField id="phone" name="phone" type="tel" label={text.phone} hint={text.phoneHint} defaultValue={person.phone ?? ""} />
            </ApiForm>
          </Panel>

          <Panel id="download" title={text.download} about={text.downloadIntro} showAbout>
            <DownloadButton url="/api/my-data/export" label={text.downloadButton} failedText={dict.errors.noAnswer} />
          </Panel>

          {requests.length > 0 ? (
            <Panel id="requests" title={text.yourRequests} about={dict.panels.askedAic}>
              <ul className="plain-list">
                {requests.map((request) => (
                  <li key={request.id} className={`stack-4 ${styles.userText}`}>
                    <h3 className={styles.entryTitle}>{text.types[request.type]}</h3>
                    <p>{request.detail}</p>
                    <p className="muted-text">
                      {request.closedAt
                        ? fill(request.status === "completed" ? text.doneOn : text.refusedOn, { date: day(request.closedAt) })
                        : fill(text.answerBy, { date: day(request.dueOn) })}
                    </p>
                    {request.answer ? <p>{fill(text.answerIs, { answer: request.answer })}</p> : null}
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>

        <div className="split-side">
          <Panel id="uses" title={text.optionalUses} about={dict.panels.uses}>
            <ul className="plain-list">
              {uses.map(({ purpose, on }) => (
                <li key={purpose} className="stack-16">
                  <div>
                    <h3 className={styles.entryTitle}>{text.uses[purpose]}</h3>
                    <p>{on ? text.isOn : text.isOff}</p>
                  </div>
                  <ApiForm
                    action="/api/consents"
                    values={{ purpose, agreed: !on }}
                    submitLabel={fill(on ? text.turnOff : text.turnOn, { use: text.useNames[purpose] })}
                    variant="secondary"
                    failedText={dict.errors.noAnswer}
                  />
                </li>
              ))}
            </ul>
          </Panel>

          <Panel id="ask" title={text.ask} about={text.askIntro} showAbout>
            <ApiForm action="/api/data-requests" submitLabel={text.askButton} failedText={dict.errors.notSaved} reset>
              <SelectField
                id="type"
                name="type"
                label={text.askType}
                options={REQUEST_TYPES.map((type) => ({ value: type, label: text.types[type] }))}
              />
              <TextAreaField id="detail" name="detail" label={text.askDetail} rows={4} maxLength={2000} {...field} />
            </ApiForm>
          </Panel>

          {kept ? (
            <Panel id="kept" title={text.ifDeleted} about={text.ifDeletedIntro} showAbout>
              <KeptList kept={kept} dict={dict} />
            </Panel>
          ) : null}
        </div>
      </div>
    </AppShell>
  );
}
