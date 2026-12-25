import { describe, expect, it } from "vitest";
import { suggestMentors, type Candidate } from "@/features/requests/suggest";

const mentor = (name: string, patch: Partial<Candidate> = {}): Candidate => ({
  id: name, name, headline: "", expertise: [], verticals: [], slots: [], startupsNow: 0, helpedBefore: 0, ...patch,
});
const slot = { id: "s", kind: "recurring" as const, weekday: 1, date: null, start: "10:00", end: "11:00" };
const need = { need: "Help with pilot licensing for B2G sales.", vertical: "Emerging Tech" };
const names = (candidates: Candidate[]) => suggestMentors(need, candidates).map((m) => m.name);

describe("mentor suggestions", () => {
  it("apply the rules in order: expertise, vertical, free time, workload, past help", () => {
    expect(
      names([
        mentor("E", { slots: [slot], startupsNow: 1, helpedBefore: 0 }),
        mentor("D", { slots: [slot], startupsNow: 1, helpedBefore: 2 }),
        mentor("C", { slots: [slot], startupsNow: 0 }),
      ])
    ).toEqual(["C", "D", "E"]);
    expect(
      names([
        mentor("Free", { slots: [slot], helpedBefore: 9 }),
        mentor("Vertical", { verticals: ["Emerging Tech"], startupsNow: 3 }),
        mentor("Expert", { expertise: ["pilots"], startupsNow: 3 }),
      ])
    ).toEqual(["Expert", "Vertical", "Free"]);
  });

  it("never offer more than three, and offer nobody when there is nobody", () => {
    expect(names(["A", "B", "C", "D"].map((name) => mentor(name)))).toEqual(["A", "B", "C"]);
    expect(names([])).toEqual([]);
  });

  it("match whole words, not letters inside other words", () => {
    const [first] = suggestMentors(need, [mentor("X", { expertise: ["b2g sales", "pilots", "ale brewing", "hr and payroll"] })]);
    expect(first?.matches).toEqual(["b2g sales", "pilots"]);
  });

  it("know that AI and HR are skills, and that \"to\" and \"us\" are not", () => {
    const matches = (needed: string, expertise: string[]) =>
      suggestMentors({ need: needed, vertical: "Emerging Tech" }, [mentor("X", { expertise })])[0]?.matches;
    expect(matches("Help us choose an AI model", ["AI", "HR", "Go to market", "Selling to us companies"])).toEqual(["AI"]);
    expect(matches("कीमत और बिक्री के लिए मदद", ["निर्यात और आयात"])).toEqual([]);
  });

  it("show the mentor who was proposed first, however they rank", () => {
    const four = ["A", "B", "C", "D"].map((name) => mentor(name, name === "D" ? {} : { verticals: ["Emerging Tech"] }));
    expect(suggestMentors({ ...need, mentorId: "D" }, four).map((m) => m.name)).toEqual(["D", "A", "B"]);
  });
});
