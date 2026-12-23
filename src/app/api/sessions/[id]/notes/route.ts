import { userRoute } from "@/features/auth/guard";
import { saveNotes } from "@/features/sessions/notes";
import { notifySession } from "@/features/sessions/notify";
import { notePayloadSchema } from "@/features/sessions/schemas";

export const POST = userRoute(notePayloadSchema, async ({ user, input, id, client, afterSave }) => {
  const { answer, justShared } = await saveNotes(client, user, id, input);
  if (justShared) afterSave(() => notifySession(id, user.id, "shared"));
  return answer;
});
