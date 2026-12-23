import { z } from "zod";
import { APP_CONFIG } from "@/config/app";
import { AppError, userRoute } from "@/features/auth/guard";
import { hasConsent } from "@/features/speech/repo";
import { getSpeechService } from "@/features/speech/service";
import { queryOne } from "@/lib/db";

const MAX_AUDIO_CHARACTERS = 4_000_000;
const SERVICE_TIMEOUT_MS = 20_000;

export const POST = userRoute(
  z.object({
    audio: z.base64().min(1).max(MAX_AUDIO_CHARACTERS),
    type: z.string().regex(/^audio\/(webm|mp4|ogg)\b/).max(60),
    language: z.enum(APP_CONFIG.speechLocales),
  }),
  async ({ user, input, client, afterSave }) => {
    const service = getSpeechService();
    if (!service) throw new AppError("speechFailed", undefined, 503);
    if (!(await hasConsent(client, user.id, "speech_to_text"))) {
      throw new AppError("speechNotAllowed", "speech_to_text", 403);
    }
    const attempt = await queryOne<{ ok: boolean }>(client, `SELECT take_attempt('speech', 60, INTERVAL '1 hour') AS ok`, []);
    if (!attempt?.ok) throw new AppError("tooManyAttempts", undefined, 429);
    // After the transaction, so a slow service never holds a database connection.
    afterSave(async () => ({
      words: await service.toText(
        Buffer.from(input.audio, "base64"),
        input.type,
        input.language,
        AbortSignal.timeout(SERVICE_TIMEOUT_MS)
      ),
    }));
    return {};
  }
);
