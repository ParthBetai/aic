import { APP_CONFIG } from "@/config/app";
import { AppError, userRoute } from "@/features/auth/guard";
import { notifyRequest } from "@/features/requests/notify";
import { getRequest, listCandidates } from "@/features/requests/repo";
import { requestMentorSchema } from "@/features/requests/schemas";
import { assertStaff } from "@/features/sessions/schedule";
import { fill } from "@/i18n/fill";
import { istDay } from "@/lib/format";

/** A portfolio manager proposes this mentor. An admin approves and asks them, whoever was proposed before. */
export const POST = userRoute(requestMentorSchema, async ({ user, input, id, client, dict, afterSave }) => {
  assertStaff(user);
  await client.query(`SELECT 1 FROM specialist_requests WHERE id = $1 FOR UPDATE`, [id]);
  const request = await getRequest(client, id);
  if (!request || ["accepted", "declined", "withdrawn"].includes(request.state)) {
    throw new AppError("noAccess", undefined, 403);
  }
  const mentor = (await listCandidates(client, request)).find((candidate) => candidate.id === input.mentorId);
  if (!mentor) throw new AppError("mentorUnavailable", "mentorId");

  if (user.role !== "admin") {
    await client.query(`UPDATE specialist_requests SET proposed_mentor_id = $2, status = 'mentor proposed' WHERE id = $1`, [
      id,
      mentor.id,
    ]);
    return { message: fill(dict.requests.proposed, { name: mentor.name }) };
  }

  await client.query(
    `UPDATE specialist_requests SET proposed_mentor_id = $2, status = 'approved', decided_by = $3, decided_at = now() WHERE id = $1`,
    [id, mentor.id, user.id]
  );
  // An earlier invitation that nobody answered goes. The audit log keeps the fact that it existed.
  await client.query(`DELETE FROM mentor_assignments WHERE specialist_request_id = $1 AND status = 'invited'`, [id]);
  await client.query(
    `INSERT INTO mentor_assignments (startup_id, mentor_id, kind, starts_on, ends_on, status, invited_at, specialist_request_id)
     VALUES ($1, $2, 'specialist', $5::date, $5::date + $3::int, 'invited', now(), $4)`,
    [request.startupId, mentor.id, APP_CONFIG.specialistDays, id, istDay()]
  );
  afterSave(() => notifyRequest(id, "mentor", "invited", "/home"));
  return { message: fill(dict.requests.asked, { name: mentor.name }) };
});
