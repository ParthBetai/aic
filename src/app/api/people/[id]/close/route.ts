import { z } from "zod";
import { APP_CONFIG } from "@/config/app";
import { AppError, userRoute, Warnings } from "@/features/auth/guard";
import { getCurrentWork, getKeptUntil, getPerson, releaseWork } from "@/features/people/repo";
import { workWarnings } from "@/features/people/warnings";
import { getDictionary, resolveLocale } from "@/i18n";
import { fill } from "@/i18n/fill";
import { sendEmail } from "@/lib/email";
import { formatIstDate } from "@/lib/format";

/** Closes the account, hides it from everyone but admins, and tells the person what is kept, why and until when. */
export const POST = userRoute(z.object({ confirmed: z.boolean() }), async ({ user, input, id, client, dict, afterSave }) => {
  if (user.role !== "admin") throw new AppError("noAccess", undefined, 403);
  if (id === user.id) throw new AppError("ownAccount");
  const person = await getPerson(client, id);
  if (!person || person.status !== "active") throw new AppError("noAccess", undefined, 404);
  if (!input.confirmed) {
    throw new Warnings([fill(dict.people.warnClose, { name: person.name }), ...workWarnings(await getCurrentWork(client, id), dict)]);
  }
  await releaseWork(client, id);
  await client.query(`UPDATE profiles SET status = 'closed' WHERE id = $1`, [id]);

  const kept = await getKeptUntil(client, id);
  const theirs = getDictionary(resolveLocale(person.language));
  const day = (date: Date) => formatIstDate(date, theirs.brand.dateLocale);
  const text = kept
    ? [
        fill(theirs.emails.closedBody, { account: day(kept.account), consents: day(kept.consents), signIns: day(kept.signIns) }),
        kept.records ? fill(theirs.emails.closedRecords, { records: day(kept.records) }) : "",
        fill(theirs.emails.closedWhy, { why: APP_CONFIG.keepReasonPlaceholder, contact: APP_CONFIG.grievanceOfficerPlaceholder }),
      ].filter(Boolean).join("\n\n")
    : "";
  await client.query(
    `UPDATE data_requests SET status = 'completed', handled_by = $2, closed_at = now(), answer = $3
     WHERE person_id = $1 AND type = 'delete' AND closed_at IS NULL`,
    [id, user.id, text]
  );
  const email = person.email;
  if (email) afterSave(async () => void (await sendEmail({ to: email, subject: theirs.emails.closedSubject, text })));
  return { next: "/people" };
});
