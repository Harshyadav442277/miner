/**
 * A model reply cut off mid-clause: "…not a recognized concept in cognitive science or any." and "…decreases with
 * altitude, giving." were served as answers (G423 audit, 2026-12-05). A sentence that ends on a word that cannot end
 * one is a truncation, whatever mark follows it. Pure.
 */
const DANGLING = /\b(?:and|or|but|nor|of|in|on|at|to|for|with|by|from|as|than|that|which|who|whose|the|a|an|any|some|each|every|is|are|was|were|be|been|being|giving|gives|including|such|about|between|into|over|under|through|while|because|if|when|where|whether|its|their|this|these|those)$/i;

export function endsDangling(text: string): boolean {
  const t = String(text ?? "").replace(/\s*\[\d+\]/g, "").replace(/[.!?"'”’)\]\s]+$/, "");
  return t.length > 0 && DANGLING.test(t);
}
