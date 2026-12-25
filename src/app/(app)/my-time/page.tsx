import { AppShell } from "@/components/app/AppShell";
import { AvailabilityList } from "@/components/app/AvailabilityList";
import { AddTimeForm, ProfileForm } from "@/components/app/MentorForms";
import styles from "@/components/ui/ui.module.css";
import { requirePage } from "@/features/auth/guard";
import { getMentor, listAvailability } from "@/features/mentoring/repo";
import { withUserDb } from "@/lib/db";

export default async function MyTimePage() {
  const page = await requirePage({ roles: ["mentor"] });
  const { dict, user } = page;
  const { mentor, slots } = await withUserDb(user.id, async (client) => ({
    mentor: await getMentor(client, user.id),
    slots: await listAvailability(client, user.id),
  }));
  const text = dict.mentors;

  return (
    <AppShell page={page} title={text.myTimeTitle} active="myTime" returnTo="/my-time">
      <div className="stack-12">
        <h1>{text.myTimeTitle}</h1>
        <p>{text.myTimeIntro}</p>
      </div>

      <section className={`stack-16 ${styles.narrow}`} aria-labelledby="times-heading">
        <h2 id="times-heading">{text.times}</h2>
        <AvailabilityList slots={slots} dict={dict} editable empty={text.timesEmpty} />
        <AddTimeForm dict={dict} />
      </section>

      <section className={`stack-16 ${styles.narrow}`} aria-labelledby="profile-heading">
        <h2 id="profile-heading">{text.profileTitle}</h2>
        <ProfileForm mentor={mentor} dict={dict} />
      </section>
    </AppShell>
  );
}
