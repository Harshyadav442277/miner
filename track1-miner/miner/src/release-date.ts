/**
 * "When does the iPhone 18 come out?" was answered with a Wikipedia sentence that names no date (production,
 * 2026-12-25), while the same introduction says when the models were released. A release question is answered by a
 * sentence that states a date, or says none was found.
 */

const MONTH = "(?:January|February|March|April|May|June|July|August|September|October|November|December)";
const DATE = new RegExp(`\\b(?:\\d{1,2} ${MONTH},? (?:19|20)\\d\\d|${MONTH} \\d{1,2},? (?:19|20)\\d\\d|${MONTH},? (?:19|20)\\d\\d|(?:19|20)\\d\\d-\\d\\d-\\d\\d|(?:spring|summer|autumn|fall|winter|early|mid|late) (?:19|20)\\d\\d)\\b`, "i");

/** A release question about a product named with its number; the source has to name that product. */
export function releasedProduct(text: string): string | null {
  const q = String(text ?? "");
  if (!/\b(?:come|comes|coming|came)\s+out\b|\breleased?\b|\blaunch(?:es|ed)?\b|\brelease\s+date\b/i.test(q)) return null;
  return q.match(/\b(?!(?:January|February|March|April|May|June|July|August|September|October|November|December|In|On|By|Since)\s)((?:i[A-Z]|[A-Z])[A-Za-z]+(?:\s[A-Z][A-Za-z]*)?\s?\d{1,3})\b(?!\s*(?:January|February|March|April|May|June|July|August|September|October|November|December))/)?.[1] ?? null;
}

export const asksReleaseDate = (text: string): boolean =>
  /\brelease\s+date\b|^\s*when\b[\s\S]*\b(?:come|comes|coming|came)\s+out\b|^\s*when\b[\s\S]*\b(?:released?|launch(?:es|ed)?|available|on sale)\b/i.test(String(text ?? ""));

export const statesDate = (sentence: string): boolean => DATE.test(sentence);

/** The sentence of an article about the product that dates its release; a release outranks an announcement. */
export function releaseSentence(product: string, sources: Array<{ n: number; title: string; text: string }>,
  split: (t: string) => string[]): { sentence: string; n: number; title: string } | null {
  const named = new RegExp(`\\b${product.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s?(\d+)$/, "\\s?$1")}(?!\\d|\\.\\d)`, "i");
  for (const verb of [/\b(?:released|launched|went on sale|goes on sale|available|release date|comes? out|due (?:out|for release))\b/i, /\b(?:launch(?:es)?|unveiled|announced|scheduled|expected)\b/i]) {
    for (const s of sources) {
      if (!named.test(s.title)) continue;
      const hit = split(s.text).find((x) => verb.test(x) && statesDate(x));
      if (hit) return { sentence: hit.trim(), n: s.n, title: s.title };
    }
  }
  return null;
}
