import { AppShell } from "@/components/app/AppShell";
import { AvailabilityList } from "@/components/app/AvailabilityList";
import { AddTimeForm, ProfileForm } from "@/components/app/MentorForms";
import { Panel } from "@/components/ui/Panel";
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
    <AppShell page={page} title={text.myTimeTitle}>
      <div className="title-row">
        <h1>{text.myTimeTitle}</h1>
      </div>
      <div className="pair">
        <Panel id="times" title={text.times} about={text.myTimeIntro} showAbout>
          <AvailabilityList slots={slots} dict={dict} editable empty={text.timesEmpty} />
          <AddTimeForm dict={dict} />
        </Panel>

        <Panel id="profile" title={text.profileTitle} about={dict.panels.profile}>
          <ProfileForm mentor={mentor} dict={dict} />
        </Panel>
      </div>
    </AppShell>
  );
}
