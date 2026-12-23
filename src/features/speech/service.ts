import type { SpeechLocale } from "@/config/app";
import { getServerEnv } from "@/lib/env";

/** AIC's chosen provider goes behind this. It must not keep the audio, and must stop when the signal does. */
export interface SpeechService {
  toText(audio: Buffer, type: string, language: SpeechLocale, signal: AbortSignal): Promise<string>;
}

const TEST_WORDS: Record<SpeechLocale, string> = {
  en: "These are test words. Farhan will send the price list by 15 January.",
  hi: "ये परीक्षण के शब्द हैं। फ़रहान 15 जनवरी तक दाम की सूची भेजेंगे।",
  bn: "এগুলো পরীক্ষার কথা। ফারহান ১৫ জানুয়ারির মধ্যে দামের তালিকা পাঠাবেন।",
};

/** Always gives the same words and sends the audio nowhere. */
const testService: SpeechService = { toText: async (_audio, _type, language) => TEST_WORDS[language] };

export function getSpeechService(): SpeechService | null {
  return getServerEnv().SPEECH_SERVICE === "test" ? testService : null;
}
