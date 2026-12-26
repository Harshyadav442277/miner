/**
 * A question that is wholly about one named party and sanctions: "Will ASML face new sanctions?",
 * "Is Gazprombank likely to be sanctioned?", "Did OFAC sanction Binance?".
 *
 * The other readers cut a sentence at words no name has, and "likely", "expected" and "going" were not among them:
 * "Gazprombank likely" was screened and cleared, a listed bank, and "Will ASML face new sanctions?" was refused as
 * naming nobody (production, 2026-12-26). Here the whole sentence has to be accounted for: an opening, the name, and
 * a rest made only of sanctions wording. Anything else in it and nothing is read, as before.
 */

const words = (s: string): Set<string> => new Set(s.split(" "));

/** Words that may follow the name. None of them is part of the party asked about. */
const REST = words("a an the any of by on in under to from for with about against us u.s usa uk eu un ofac sdn non-sdn united states kingdom nations european union " +
  "treasury security council consolidated financial official list lists listed listing watchlist blacklist blacklisted sanction sanctions sanctioned " +
  "designated designation delisted added removed banned blocked frozen restrictions measures subject face faces facing get gets getting be been become " +
  "going likely expected set still currently now ever also soon again new additional further more next this year month future or and imposed hit");

/** One of these has to follow, or the question is not about sanctions. */
const ABOUT = /\b(?:sanction(?:s|ed)?|blacklist(?:ed)?|designat(?:ed|ion)|delisted|sdn|ofac|watchlist|listed|lists?)\b/i;

/** Words that are never a party's name, or part of one, in these openings. */
const NOT_NAME = words("it they he she we you i this that these those there my our your their his her its the a an any some company firm vendor supplier client " +
  "customer counterparty person entity party anyone someone anybody somebody who what which true likely possible safe new more additional secondary primary " +
  "further sanctions sanction list");
/** A country or a government named alone is not a party here; inside a longer name it is ("Bank of China"). */
const NOT_ALONE = words("russia russian iran iranian china chinese korea korean cuba cuban syria syrian belarus venezuela myanmar crimea europe america " +
  "american government country countries ofac us uk eu un treasury");

const ACTOR = String.raw`(?:ofac|the\s+us\s+treasury|the\s+treasury|the\s+us|the\s+united\s+states|the\s+eu|the\s+european\s+union|the\s+uk|the\s+un|washington|brussels|treasury)`;
const ACT = String.raw`(?:sanction(?:ed|ing)?|designat(?:e|ed|ing)|blacklist(?:ed|ing)?|delist(?:ed|ing)?|(?:lift|impose)(?:d|ing)?\s+(?:new\s+|more\s+)?sanctions\s+(?:on|against))`;
/** "Did OFAC sanction X?": the name follows the act. */
const BY_ACTOR = new RegExp(String.raw`^(?:did|does|do|has|have|will|would|could|might|is|are)\s+${ACTOR}\s+(?:ever\s+|now\s+|going\s+to\s+|about\s+to\s+|likely\s+to\s+)?${ACT}\s+(.+)$`, "i");
/** The openings before a name that is followed by what is asked of it. */
const OPENING = /^(?:(?:do\s+you\s+think|is\s+it\s+(?:true|likely|possible)\s+that|what\s+are\s+the\s+(?:chances|odds)(?:\s+that|\s+of)?|how\s+likely\s+is\s+it\s+that)\s+|(?:will|would|could|might|may|can|is|are|was|were|has|have|had)\s+)(.+)$/i;

/** The one name such a question is about, or null when the sentence holds anything this does not account for. Pure. */
export function askedName(text: string): string | null {
  const t = String(text ?? "").slice(0, 500).trim().replace(/\s*[?.!]+$/, "");
  const byActor = t.match(BY_ACTOR)?.[1];
  const body = byActor ?? t.match(OPENING)?.[1];
  if (!body || /[,;:"“”()?!\n]/.test(body)) return null;
  const w = body.split(/\s+/);
  if (/^the$/i.test(w[0]!)) w.shift();
  // The name is what comes before the first stretch that is sanctions wording to the end. After an actor's verb the
  // name may be the whole rest.
  let end = 0;
  while (end < w.length && !REST.has(w[end]!.toLowerCase())) end++;
  // "Bank of China", "Ministry of Defence": "of" and "for" join a name when a name word follows.
  while (end > 0 && end + 1 < w.length && /^(?:of|for)$/i.test(w[end]!) && !REST.has(w[end + 1]!.toLowerCase())) {
    end += 1;
    while (end < w.length && !REST.has(w[end]!.toLowerCase())) end++;
  }
  const name = w.slice(0, end);
  const rest = w.slice(end);
  if (!name.length || name.length > 8 || !rest.every((x) => REST.has(x.toLowerCase()) || /^20\d\d$/.test(x))) return null;
  if (!byActor && !ABOUT.test(rest.join(" "))) return null;
  if (name.some((x) => NOT_NAME.has(x.toLowerCase().replace(/['’]s$/, "")))) return null;
  if (name.every((x) => NOT_ALONE.has(x.toLowerCase().replace(/['’]s$/, "")))) return null;
  // In a sentence that has capitals, a name is written with them; "Ivan the plumber" is left to the other readers.
  const cased = /\p{Lu}/u.test(t.slice(1));
  if (cased && !name.every((x) => /^[\p{Lu}\p{N}]/u.test(x) || /^(?:of|for|de|da|del|bin|al-.+|von|van)$/.test(x) || /\p{Lu}/u.test(x))) return null;
  const out = name.join(" ").replace(/['’]s$/i, "");
  return /\p{L}{2}/u.test(out) ? out : null;
}

/** Does the question ask what will happen to a listing, which the lists cannot say? Pure. */
export function asksFuture(text: string): boolean {
  const t = String(text ?? "").slice(0, 500);
  return /\b(?:sanction|sanctions|sanctioned|designat\w+|blacklist\w*|delist\w*|sdn|list|listed)\b/i.test(t)
    && /\b(?:will\s+(?!(?:i|we|you)\b)|could\s+(?!(?:i|we|you)\b)|might\b|going\s+to\s+(?:be|face|get|sanction|designate|add|impose|lift)\b|(?:likely|expected|about|set)\s+to\b|chances|odds|in\s+the\s+future|next\s+(?:week|month|year))/i.test(t)
    && /[?]|^\s*(?:will|could|might|would|is|are|do\s+you|what|how)\b/i.test(t);
}
