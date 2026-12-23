import { notFound } from "next/navigation";
import { ApiForm } from "@/components/app/ApiForm";
import { AppShell } from "@/components/app/AppShell";
import { KeptList } from "@/components/app/KeptList";
import { AppLink } from "@/components/ui/AppLink";
import { TextField } from "@/components/ui/Field";
import { SelectField } from "@/components/ui/SelectField";
import styles from "@/components/ui/ui.module.css";
import { isUuid, requirePage } from "@/features/auth/guard";
import { getKeptUntil, getPerson } from "@/features/people/repo";
import { fill } from "@/i18n/fill";
import { withUserDb } from "@/lib/db";
import { formatIstDate } from "@/lib/format";

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await requirePage({ roles: ["admin"] });
  const { id } = await params;
  const { user, dict } = page;
  const text = dict.people;
  const data = isUuid(id)
    ? await withUserDb(user.id, async (client) => ({ person: await getPerson(client, id), kept: await getKeptUntil(client, id) }))
    : null;
  if (!data?.person) notFound();
  const { person, kept } = data;
  const field = { required: true, requiredText: dict.common.required };
  const send = { failedText: dict.errors.notSaved };

  return (
    <AppShell page={page} title={dict.nav.peopleAndAccess} active={null} returnTo={`/people/${id}`}>
      <div className={`stack-12 ${styles.userText}`}>
        <p>
          <AppLink href="/people">{text.back}</AppLink>
        </p>
        <h1>{person.name}</h1>
        <p>
          {dict.roles[person.role]}.{" "}
          {person.closedAt
            ? fill(text.closedOn, { date: formatIstDate(person.closedAt, dict.brand.dateLocale) })
            : fill(text.joinedOn, { date: formatIstDate(person.createdAt, dict.brand.dateLocale) })}
        </p>
      </div>
      {person.status === "active" ? (
        <>
          <section className={`stack-12 ${styles.narrow}`} aria-labelledby="details-heading">
            <h2 id="details-heading">{text.details}</h2>
            <ApiForm {...send} action={`/api/people/${id}`} submitLabel={dict.page.saveChanges}>
              <TextField id="fullName" name="fullName" label={dict.auth.fullNameLabel} maxLength={120} defaultValue={person.name} {...field} />
              <TextField id="email" name="email" type="email" label={dict.privacy.email} hint={text.emailHint} defaultValue={person.email ?? ""} {...field} />
              <TextField id="phone" name="phone" type="tel" label={dict.privacy.phone} defaultValue={person.phone ?? ""} />
            </ApiForm>
          </section>
          {person.id === user.id ? (
            <p>{text.ownAccount}</p>
          ) : (
            <>
              <section className={`stack-12 ${styles.narrow}`} aria-labelledby="role-heading">
                <h2 id="role-heading">{text.changeRole}</h2>
                <p>
                  {text.roleIntro} <AppLink href="/people#rules-heading">{text.seeRules}</AppLink>
                </p>
                <ApiForm {...send} action={`/api/people/${id}/role`} submitLabel={text.changeRole} confirmLabel={text.changeRoleAnyway} variant="secondary">
                  <SelectField
                    id="role"
                    name="role"
                    label={dict.auth.inviteRoleLabel}
                    defaultValue={person.role}
                    options={Object.entries(dict.roles).map(([value, label]) => ({ value, label }))}
                  />
                </ApiForm>
              </section>
              <section className={`stack-12 ${styles.narrow}`} aria-labelledby="close-heading">
                <h2 id="close-heading">{text.closeAccount}</h2>
                <p>{text.closeIntro}</p>
                {kept ? <KeptList kept={kept} dict={dict} /> : null}
                <ApiForm {...send} action={`/api/people/${id}/close`} submitLabel={text.closeAccount} confirmLabel={text.closeConfirm} variant="danger" />
              </section>
            </>
          )}
        </>
      ) : kept ? (
        <section className="stack-12">
          <h2>{text.stillKept}</h2>
          <KeptList kept={kept} dict={dict} />
        </section>
      ) : null}
    </AppShell>
  );
}
