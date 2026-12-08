/**
 * Small readings WEB_SEARCH makes of its request and of what comes back. Found on production 2026-12-08.
 */

/** Words that ask for something without naming what it is about. */
const GENERIC = new Set(("what whats is are was were the a an of on in about for to me us give tell show find search web latest newest news "
  + "update updates recent current currently today now any there please information info some more happening happened developments "
  + "development headlines announcement announcements status new who when where how much many which why did does do will can has have "
  + "been price version release released date ceo founder president winner population rate decision s").split(" "));
/** A word that points at a subject named elsewhere. "this week" points at the calendar. */
const REFERS = /\b(?:this|that|these|those)\b(?!\s+(?:week|month|year|morning|evening|season|quarter|summer|winter))|\b(?:it|its|they|them|their|he|she|his|her)\b|\bthe\s+(?:topic|subject|company|matter|above)\b/i;

/**
 * The two readings of a web search request. The engine sends `topic` ("the subject to search for") beside `query` in
 * half of requests, and the glued string broke the exact readers, whose patterns end with the question: "latest stable
 * version of Python? programming" was answered with a headline about an accounting system.
 *   `full`  the question with the topic appended: what the news and encyclopedia search has always been given.
 *   `exact` what the price, documentation, release and office readers are given: the question alone, unless it points
 *           at the topic or names nothing of its own.
 */
export function readings(query: string, topic: string): { exact: string; full: string } {
  const q = String(query ?? "").trim();
  const t = String(topic ?? "").trim();
  if (!q || !t) return { exact: q || t, full: q || t };
  if (q.toLowerCase().includes(t.toLowerCase())) return { exact: q, full: q };
  const full = `${q} ${t}`;
  const names = (q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).some((w) => !GENERIC.has(w));
  return { exact: REFERS.test(q) || !names ? full : q, full };
}

/** A market-data page ("… (307.DE) Stock Price, News, Quote & History") is not a report on the company. */
export function isQuotePage(title: string, question: string): boolean {
  if (/\b(?:stock|share)s?\b|\bquote\b/i.test(question)) return false;
  return /\bstock\s+price\b[^|]{0,30}\bquote\b|\bquote\s*(?:&|and)\s*history\b|\bstock\s+quote\b/i.test(title);
}

/** "…, but they do not name the winners": the model's remark about its headlines, not part of the answer. */
export function trimUnanswered(sentence: string): string {
  return sentence.replace(/,\s*(?:but|though|although)\s+(?:(?:they|these|it|the\s+(?:reports?|sources?|articles?))\s+)?do(?:es)?\s+not\s+(?:name|specify|say|state|mention|identify|give)\b.*$/i, ".");
}
