import { describe, expect, it } from "vitest";
import { en } from "@/i18n/en";
import { boundaryText } from "@/i18n/boundary";
import { hi } from "@/i18n/hi";

const flatten = (value: unknown, path: string): [string, string][] =>
  typeof value === "string"
    ? [[path, value]]
    : Object.entries(value as object).flatMap(([key, inner]) => flatten(inner, `${path}.${key}`));

describe("the Hindi texts", () => {
  const english = new Map([...flatten(en, "text"), ...flatten(boundaryText.en, "boundary")]);
  const hindi = [...flatten(hi, "text"), ...flatten(boundaryText.hi, "boundary")];

  it("are written in Hindi, apart from names and codes", () => {
    const allowed = ["text.brand.dateLocale", "text.brand.languages.en", "text.brand.languages.bn"];
    const wrong = hindi.filter(([path, text]) => !allowed.includes(path) && /\p{L}/u.test(text.replace(/\{\w+\}/g, "")) && !/\p{Script=Devanagari}/u.test(text));
    expect(wrong).toEqual([]);
  });

  it("fill in the same values as the English ones", () => {
    const marks = (text = "") => [...new Set(text.match(/\{\w+\}/g))].sort();
    expect(hindi.filter(([path, text]) => marks(text).join() !== marks(english.get(path)).join())).toEqual([]);
  });
});
