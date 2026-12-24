import { afterEach, describe, expect, it } from "vitest";
import { getSpeechService } from "@/features/speech/service";
import { dateIn, suggestAction } from "@/features/sessions/suggest-action";
import { resetServerEnvCache } from "@/lib/env";

const WEDNESDAY = "2026-12-23";
const people = [
  { id: "f", name: "Farhan Ali" },
  { id: "a", name: "Aarti Rao" },
  { id: "s", name: "Sunita Rao" },
];

describe("what spoken words say about the next action", () => {
  it.each([
    ["Send it by 15 January.", "2027-01-15"],
    ["Send it by January 15th.", "2027-01-15"],
    ["Send it by the 30 Dec", "2026-12-30"],
    ["Send it by 23 December.", "2026-12-23"],
    ["Send it by Friday.", "2026-12-25"],
    ["Send it by Wednesday.", "2026-12-30"],
    ["Send it tomorrow.", "2026-12-24"],
    ["१५ जनवरी तक सूची भेजेंगे।", "2027-01-15"],
    ["शुक्रवार तक भेजेंगे।", "2026-12-25"],
    ["১৫ জানুয়ারির মধ্যে পাঠাবেন।", "2027-01-15"],
    ["শুক্রবারের মধ্যে পাঠাবেন।", "2026-12-25"],
    ["Send it by 31 February.", ""],
    ["We may march on.", ""],
    ["Call 15 dealers.", ""],
  ])("%s", (words, day) => expect(dateIn(words, WEDNESDAY)).toBe(day));

  it("names an owner only when exactly one person is named, in the last sentence", () => {
    const owner = (words: string) => suggestAction(words, people, WEDNESDAY).ownerId;
    expect(owner("We met Aarti. farhan's list comes next.")).toBe("f");
    expect(owner("Farhan and Aarti will call them.")).toBe("");
    expect(owner("Farhana will call them.")).toBe("");
  });
});

describe("the speech service", () => {
  const before = process.env.SPEECH_SERVICE;
  const withSetting = (value: string | undefined) => {
    if (value === undefined) delete process.env.SPEECH_SERVICE;
    else process.env.SPEECH_SERVICE = value;
    process.env.DATABASE_URL ??= "postgres://unused";
    process.env.DATABASE_AUTH_URL ??= "postgres://unused";
    process.env.APP_ORIGIN ??= "http://127.0.0.1:3000";
    process.env.AUTH_SECRET ??= "unit-test-secret-value";
    process.env.MFA_ENCRYPTION_KEY ??= "unit-test-secret-value";
    resetServerEnvCache();
    return getSpeechService();
  };
  afterEach(() => void withSetting(before));

  it("is off unless it is switched on", () => {
    expect(withSetting(undefined)).toBeNull();
    expect(withSetting("off")).toBeNull();
  });

  it("answers in the three languages in test", async () => {
    const service = withSetting("test");
    const say = (language: "en" | "hi" | "bn") =>
      service?.toText(Buffer.from("x"), "audio/webm", language, AbortSignal.timeout(1000));
    expect(await say("en")).toMatch(/[a-z]/);
    expect(await say("hi")).toMatch(/\p{Script=Devanagari}/u);
    expect(await say("bn")).toMatch(/\p{Script=Bengali}/u);
  });
});
