import { AppError, userRoute } from "@/features/auth/guard";
import { getPerson } from "@/features/people/repo";
import { getDataRequest } from "@/features/privacy/repo";
import { dataAnswerSchema } from "@/features/privacy/schemas";
import { sendLinks } from "@/lib/email";

/** Closing the account is what completes a request to delete, so that one can only be refused here. */
export const POST = userRoute(dataAnswerSchema, async ({ user, input, id, client, dict, afterSave }) => {
  if (user.role !== "admin") throw new AppError("noAccess", undefined, 403);
  const request = await getDataRequest(client, id);
  if (!request || request.closedAt || (request.type === "delete" && input.status === "completed")) {
    throw new AppError("noAccess", undefined, 404);
  }
  await client.query(
    `UPDATE data_requests SET status = $2, answer = $3, handled_by = $4, closed_at = now() WHERE id = $1`,
    [id, input.status, input.answer, user.id]
  );
  const person = await getPerson(client, request.personId);
  if (person?.email && person.status === "active") {
    const to = { email: person.email, language: person.language };
    afterSave(() => sendLinks([to], "answered", "/my-data"));
  }
  return { message: dict.page.changesSaved };
});
