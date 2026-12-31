/** Fills {placeholders} in a translated sentence, so word order stays with the translator. */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => String(values[key] ?? whole));
}

/** The sentence for this many. */
export const count = (n: number, texts: { none?: string; one: string; many: string }): string =>
  n === 0 && texts.none ? texts.none : n === 1 ? texts.one : fill(texts.many, { n });
