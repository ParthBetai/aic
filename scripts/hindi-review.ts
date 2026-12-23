import fs from "node:fs";
import { boundaryText } from "@/i18n/boundary";
import { en } from "@/i18n/en";
import { hi } from "@/i18n/hi";

type Texts = { [key: string]: string | Texts };

/** Writes every text beside its translation, for a fluent speaker to read in a spreadsheet. */
function rows(english: Texts, hindi: Texts, path: string): string[][] {
  return Object.entries(english).flatMap(([key, text]) => {
    const other = hindi[key] ?? "";
    const place = path ? `${path}.${key}` : key;
    if (typeof text !== "string") return typeof other === "string" ? [] : rows(text, other, place);
    return typeof other === "string" ? [[place, text, other, ""]] : [];
  });
}

const { uiShowcase: _en, ...enTexts } = en;
const { uiShowcase: _hi, ...hiTexts } = hi;
const all = [
  ["Place", "English", "Hindi", "Reviewer's correction"],
  ...rows(enTexts as Texts, hiTexts as Texts, ""),
  ...rows(boundaryText.en, boundaryText.hi, "failedPage"),
];
const csv = all.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")).join("\r\n");
// The mark at the start makes Excel read it as UTF-8.
fs.writeFileSync("docs/hindi-review.csv", `\uFEFF${csv}\r\n`);
process.stdout.write(`${all.length - 1} texts\n`);
