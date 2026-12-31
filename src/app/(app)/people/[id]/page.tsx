import { notFound } from "next/navigation";
import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { KeptList } from "@/components/app/KeptList";
import records from "@/components/app/records.module.css";
import { AppLink } from "@/components/ui/AppLink";
import { TextField } from "@/components/ui/Field";
import { Initials } from "@/components/ui/Initials";
import { SelectField } from "@/components/ui/SelectField";
import { Panel } from "@/components/ui/Panel";
import { isUuid, requirePage } from "@/features/auth/guard";
import { getKeptUntil, getPerson, listStartupChoices } from "@/features/people/repo";
import { fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatIstDate } from "@/lib/format";

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await requirePage({ roles: ["admin"] });
  const { id } = await params;
  const { user, dict } = page;
  const text = dict.people;
  const data = isUuid(id)
    ? await withUserDb(user.id, async (client) => ({
        person: await getPerson(client, id),
        kept: await getKeptUntil(client, id),
        startups: await listStartupChoices(client, id),
      }))
    : null;
  if (!data?.person) notFound();
  const { person, kept, startups } = data;
  const founderOf = startups.filter((startup) => startup.isFounder);
  const others = startups.filter((startup) => !startup.isFounder);
  const field = { required: true, requiredText: dict.common.required };
  const send = { failedText: dict.errors.notSaved };

  return (
    <AppShell
      page={page}
      title={dict.nav.peopleAndAccess}
      heading={person.name}
      lead={`${dict.roles[person.role]}${dict.brand.stop} ${
        person.closedAt
          ? fill(text.closedOn, { date: formatIstDate(person.closedAt, dict.brand.dateLocale) })
          : fill(text.joinedOn, { date: formatIstDate(person.createdAt, dict.brand.dateLocale) })
      }`}
      back={{ href: "/people", label: text.back }}
    >
      {person.status === "active" ? (
        <div className="split">
          <div className="split-main">
            <Panel id="details" title={text.details} about={dict.panels.personDetails}>
              <ApiForm {...send} action={`/api/people/${id}`} submitLabel={dict.page.saveChanges}>
                <TextField
                  id="fullName"
                  name="fullName"
                  label={dict.auth.fullNameLabel}
                  maxLength={120}
                  defaultValue={person.name}
                  {...field}
                />
                <TextField
                  id="email"
                  name="email"
                  type="email"
                  label={dict.privacy.email}
                  hint={text.emailHint}
                  defaultValue={person.email ?? ""}
                  {...field}
                />
                <TextField id="phone" name="phone" type="tel" label={dict.privacy.phone} defaultValue={person.phone ?? ""} />
              </ApiForm>
            </Panel>
            {person.role === "founder" ? (
              <Panel id="startups" title={dict.startups.title} about={dict.panels.founderOf}>
                {founderOf.length > 0 ? (
                  <ul className={`plain-list ${records.rows}`}>
                    {founderOf.map((startup) => (
                      <li key={startup.id} className="action-row">
                        <div className="person">
                          <Initials name={startup.name} kind="startup" />
                          <div>
                            <p>
                              <AppLink href={`/startups/${startup.id}`}>{startup.name}</AppLink>
                            </p>
                          </div>
                        </div>
                        <ApiForm
                          {...send}
                          action={`/api/people/${id}/startups`}
                          values={{ startupId: startup.id, isFounder: false }}
                          submitLabel={dict.mentors.remove}
                          confirmLabel={text.removeConfirm}
                          about={startup.name}
                          variant="secondary"
                        />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted-text">{text.startupsNone}</p>
                )}
                {others.length > 0 ? (
                  <ApiForm
                    {...send}
                    action={`/api/people/${id}/startups`}
                    values={{ isFounder: true }}
                    submitLabel={text.addToStartup}
                    reset
                  >
                    <SelectField
                      id="startupId"
                      name="startupId"
                      label={dict.startups.startup}
                      options={[
                        { value: "", label: dict.page.chooseOne },
                        ...others.map((startup) => ({ value: startup.id, label: startup.name })),
                      ]}
                      {...field}
                    />
                  </ApiForm>
                ) : null}
              </Panel>
            ) : null}
          </div>
          <div className="split-side">
            {person.id === user.id ? (
              <p>{text.ownAccount}</p>
            ) : (
              <>
                <Panel id="role" title={text.changeRole} about={dict.panels.role}>
                  <p>
                    {text.roleIntro} <AppLink href="/people#rules-heading">{text.seeRules}</AppLink>
                  </p>
                  <ApiForm
                    {...send}
                    action={`/api/people/${id}/role`}
                    submitLabel={text.changeRole}
                    confirmLabel={text.changeRoleAnyway}
                  >
                    <SelectField
                      id="role"
                      name="role"
                      label={dict.auth.inviteRoleLabel}
                      defaultValue={person.role}
                      options={Object.entries(dict.roles).map(([value, label]) => ({ value, label }))}
                    />
                  </ApiForm>
                </Panel>
                <Panel id="close" title={text.closeAccount} about={dict.panels.close}>
                  <p>{text.closeIntro}</p>
                  {kept ? <KeptList kept={kept} dict={dict} /> : null}
                  <ApiForm
                    {...send}
                    action={`/api/people/${id}/close`}
                    submitLabel={text.closeAccount}
                    confirmLabel={text.closeConfirm}
                    variant="danger"
                  />
                </Panel>
              </>
            )}
          </div>
        </div>
      ) : kept ? (
        <Panel id="kept" title={text.stillKept} about={dict.panels.kept}>
          <KeptList kept={kept} dict={dict} />
        </Panel>
      ) : null}
    </AppShell>
  );
}
