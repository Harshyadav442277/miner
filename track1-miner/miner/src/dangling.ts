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

/**
 * A brief that points at text it is not followed by: "Several papers on CRISPR base editing are listed above." was served
 * as the answer, where `answer` is read on its own and nothing is above it (production audit, 2026-12-05). A sentence
 * that sends the reader elsewhere is not an answer, so the route's own lead stands instead. Pure.
 */
export function refersElsewhere(text: string): boolean {
  return /\b(?:listed|shown|given|described|mentioned|provided|detailed|outlined)\s+(?:above|below)\b|\b(?:see|as\s+(?:noted|stated))\s+(?:above|below)\b|\bthe\s+(?:above|following)\s+(?:list|papers|results|studies)\b/i.test(String(text ?? ""));
}
