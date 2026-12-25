import type { SlotRow } from "@/features/mentoring/repo";

export interface Candidate {
  id: string;
  name: string;
  headline: string;
  expertise: string[];
  verticals: string[];
  slots: SlotRow[];
  startupsNow: number;
  helpedBefore: number;
}

export interface Suggestion extends Candidate {
  /** What the request asks about and this mentor knows. */
  matches: string[];
  sameVertical: boolean;
}

const LIMIT = 3;
const SMALL_WORDS = new Set("and for the with an as at be by do go he if in is it me my no of on or so to up us we am".split(" "));
const words = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    // Two letters are a word only in the Latin script, as in AI, HR and UX.
    .filter((word) => (word.length > 2 || /^[a-z0-9]{2}$/.test(word)) && !SMALL_WORDS.has(word));

/** "pilots" matches "pilot". Shorter words must be the same. */
const sameWord = (a: string, b: string): boolean => {
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return short === long || (short.length > 3 && long.startsWith(short));
};

/**
 * Plain rules in a fixed order: expertise, vertical, free time, workload, past help here. The first difference decides.
 * shortcut: compares whole words, so a need written in Hindi matches only Hindi expertise; ask founders for a topic if that hurts.
 */
export function suggestMentors(
  /** mentorId: someone is proposed already. An admin came to decide about them, so they come first. */
  request: { need: string; vertical: string; mentorId?: string | null },
  candidates: ReadonlyArray<Candidate>
): Suggestion[] {
  const asked = words(request.need);
  return candidates
    .map((mentor) => ({
      ...mentor,
      matches: mentor.expertise.filter((skill) => words(skill).some((word) => asked.some((w) => sameWord(w, word)))),
      sameVertical: mentor.verticals.includes(request.vertical),
    }))
    .sort(
      (a, b) =>
        Number(b.id === request.mentorId) - Number(a.id === request.mentorId) ||
        b.matches.length - a.matches.length ||
        Number(b.sameVertical) - Number(a.sameVertical) ||
        Number(b.slots.length > 0) - Number(a.slots.length > 0) ||
        a.startupsNow - b.startupsNow ||
        b.helpedBefore - a.helpedBefore ||
        a.name.localeCompare(b.name)
    )
    .slice(0, LIMIT);
}
