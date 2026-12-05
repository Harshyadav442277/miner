/**
 * A model reply cut off mid-clause: "…not a recognized concept in cognitive science or any." and "…decreases with
 * altitude, giving." were served as answers (G423 audit, 2026-12-05). A sentence that ends on a word that cannot end
 * one is a truncation, whatever mark follows it. Only such words are listed: a preposition, a copula or a pronoun can
 * end a sentence ("what it is about", "than it was", "like this"), so none is here. Pure.
 */
const DANGLING = /\b(?:and|or|but|nor|the|a|an|any|of|its|their|whose|such|giving|gives|including|because)$/i;

export function endsDangling(text: string): boolean {
  const t = String(text ?? "").replace(/\s*\[\d+\]/g, "").replace(/[.!?"'”’)\]\s]+$/, "");
  return t.length > 0 && DANGLING.test(t);
}
