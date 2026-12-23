import { AppError, userRoute } from "@/features/auth/guard";
import { noticeSchema } from "@/features/privacy/schemas";

/** Always a new version. There is no way to change or remove one that people have already agreed to. */
export const POST = userRoute(noticeSchema, async ({ user, input, client, dict }) => {
  if (user.role !== "admin") throw new AppError("noAccess", undefined, 403);
  await client.query(
    `INSERT INTO notices (version, language, body, published_at) VALUES ($1, 'en', $2, now()), ($1, 'hi', $3, now())`,
    [input.version, input.en, input.hi]
  );
  return { message: dict.privacy.noticePublished };
});
