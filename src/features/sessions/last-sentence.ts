/** A first guess at the next action: people usually end with it. The mentor sees it and can change it. */
export function lastSentence(text: string): string {
  const sentences = text.split(/(?<=[.!?।])\s+|\n+/).map((part) => part.trim()).filter(Boolean);
  return (sentences.at(-1) ?? "").slice(0, 500);
}
