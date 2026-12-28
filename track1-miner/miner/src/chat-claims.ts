/**
 * What /chat does with claims a model cannot back, and with questions that have nothing to answer: a reply that is stale
 * or recalled is marked or replaced, never served as fact. Pure and chat-only; see chat-guard.ts for the rest. Each rule
 * answers a defect from the 2026-12-06 held-out audit (docs/evidence/chat-heldout-2026-12-06).
 */
import { endsDangling } from "./dangling";

/* ---------- briefs that stop short ---------- */
const FOREIGN_DANGLING = new Set(["de", "en", "el", "los", "las", "una", "que", "por", "para", "del", "du", "le", "une", "et", "ou", "avec", "pour", "dans",
  "der", "das", "und", "oder", "von", "zu", "ein", "eine", "em", "da", "uma", "com", "и", "в", "на", "с", "по", "к", "от", "для", "то", "что"]);
/**
 * A brief that is a sentence cut off: it ends on an English word no sentence ends on, or on a Spanish, French, German,
 * Portuguese or Russian one, an abbreviation ("e.g."), a list marker ("1) Pilcher."), or has an unclosed bracket. Each was
 * served as the scored field: "... (36) and then.", "luz en.", "Use kill with the process ID, e.g.", "... (SELECT MAX(salary)."
 * (held-out M11, L12, R08, K04, H05). Pure.
 */
export function briefBroken(b: string): boolean {
  const t = b.trim().replace(/[.!?。！？…]+$/, "");
  if (!t) return true;
  if (endsDangling(b) || /\b(?:and then|but then|which|where|also)$/i.test(t)) return true;
  if (/\b(?:e\.g|i\.e|vs|approx|cf)$/i.test(t)) return true;
  const last = t.split(/\s+/).pop() ?? "";
  if (FOREIGN_DANGLING.has(last)) return true;
  if (/(?:^|\s)\d\)\s+\S+$/.test(t)) return true;
  const open = (t.match(/[([{]/g) ?? []).length, close = (t.match(/[)\]}]/g) ?? []).length;
  return open > close;
}

/**
 * `sentence` as a brief of at most `n` characters that does not stop short: cut at the last clause mark that leaves four
 * words, else at a word with any dangling words dropped, ending ".". clauseBrief (shared) left "... a foldable iPhone and
 * plans." when it cut at a space. Pure.
 */
export function shortBrief(sentence: string, n = 80): string {
  const t = sentence.replace(/\s+/g, " ").trim();
  if (t.length <= n && !briefBroken(t)) return t;
  const head = t.slice(0, n);
  for (let i = head.length - 1; i >= 20; i--) {
    if (![", ", "; ", ": ", " — ", " - "].some((s) => t.startsWith(s, i)) || i + 1 > n - 1) continue;
    const out = head.slice(0, i).replace(/[.,;:!?\s—-]+$/, "");
    if (out.split(" ").length >= 4 && !briefBroken(out)) return `${out}.`;
  }
  const words = head.split(" ").slice(0, -1);
  while (words.length > 4 && briefBroken(words.join(" "))) words.pop();
  return `${words.join(" ").replace(/[.,;:!?\s—-]+$/, "")}.`;
}

/** `model` is a proper prefix of the reply's first sentence: the model wrote its brief by cutting its reply short. Pure. */
export function isPrefixCut(model: string, first: string): boolean {
  const n = (s: string): string => s.toLowerCase().replace(/[\s.!?。！？…]+/g, " ").trim();
  const m = n(model), f = n(first);
  return m.length > 0 && f.length > m.length + 3 && f.startsWith(m);
}

// A full stop added at the 80 character limit can hide a cut through a phrase.
// A complete clause before a comma or a separate explanation can stand alone.
export function clippedForecast(brief: string, first: string): boolean {
  const head = brief.trim().replace(/[.!?…]+$/, "").toLowerCase();
  if (!head) return false;
  // "no space agency has a funded." was served, cut inside "a funded, confirmed plan" (production, 2026-12-28).
  // Both words of the pair must read as adjectives: "a deal, ...", "the Fed, ..." and "a trial, ..." end a whole clause.
  const rest = first.slice(head.length).toLowerCase();
  if (first.toLowerCase().startsWith(head) && /\b(?:a|an|the|no|any)\s+\w{3,}(?:ed|ful|less|ive|ous|able|ible)$/.test(head)
    && /^, \w{3,}(?:ed|ful|less|ive|ous|able|ible|al|ic|ing)\s+\w/.test(rest)) return true;
  if (!first.toLowerCase().startsWith(head + " ")) return false;
  return !/^(?:because|although|though|since|but|while|if|unless|when)\b/i.test(first.slice(head.length + 1));
}

/** Only correct an explicit negation of the event asked about. A negative reason
 * ("costs won't rise") can support a positive prediction about a different event. */
export function negativeForecast(message: string, first: string): boolean {
  const m = /^Likely:\s+(.{1,80}?)\s+(?:will not|won['’]t)\s+(.+)$/i.exec(first);
  if (!m || !/^will\s/i.test(message) || /\b(?:not|or|unless|if)\b/i.test(message)) return false;
  const words = (s: string) => s.toLowerCase().replace(/[.?!]+$/, "").replace(/\bevery\b/g, "all").split(/\s+/);
  const asked = words(message.replace(/^will\s+/i, ""));
  const predicted = words(m[1] + " " + m[2]);
  return asked.length >= 2 && asked.every((word, i) => word === predicted[i] ||
    (asked.slice(Math.max(0, i - 3), i).includes("all") && word === predicted[i] + "s"));
}

/** Keep the model's actual condition when a forecast's opening is too long for the brief. */
export function forecastFallback(first: string, verdict: string, asked = ""): string {
  const lead = verdict + ": ";
  const body = first.replace(/^(?:Likely|Unlikely|Uncertain):\s*/i, "");
  const condition = body.match(/\bdepends on (.+?)(?:, |[.!?]$)/i)?.[1];
  const uncertainty = body.match(/^(.{3,52}) will decide whether\b/i)?.[1];
  const core = body.split(/\s+(?:as|because|although|since|while)\s+/i)[0]!;
  const options = [
    core !== body && !/^(?:if|when|while|as|because)\b/i.test(core) && core,
    condition && "it depends on " + condition,
    uncertainty && "it depends on " + uncertainty,
    body.replace(/^(?:growing|future|currently|ongoing)\s+/i, "").replace(/[.!?]$/, ""),
  ];
  for (const text of options) {
    if (text && text.split(/\s+/).length >= 3 && !briefBroken(text) && lead.length + text.length < 80) return lead + text + ".";
  }
  // A short yes-or-no question is named back: "the forecast favors this outcome" did not say which outcome.
  const question = asked.replace(/\s+/g, " ").trim();
  if (verdict !== "Uncertain" && /^will\s[^.?!"]+\?$/i.test(question) && !/\bor\b/i.test(question)) {
    const named = `${lead}${verdict === "Likely" ? "yes" : "no"} to "${question}"`;
    if (named.length <= 80) return named;
  }
  return lead + (verdict === "Uncertain" ? "there is too little evidence for a firm prediction."
    : verdict === "Likely" ? "the forecast favors this outcome." : "the forecast weighs against this outcome.");
}

/* ---------- facts that are stale or cannot be known ---------- */
const STALE_FUTURE = /\b(?:has|have|had)\s*(?:not|n['’]t)\s+(?:yet\s+)?(?:occurred|happened|taken\s+place|been\s+(?:announced|decided|held|played|released|determined|chosen))\b|\bnot\s+(?:yet\s+)?(?:been\s+)?(?:announced|decided|held|played|released|determined)\s+yet\b|\bhasn['’]t\s+(?:been\s+)?(?:announced|decided|held|played|released|determined|happened|occurred)\s+yet\b/i;
/**
 * A reply that says an event has not happened yet, or is scheduled, while naming a year that has begun: the model's memory
 * speaking about a past date ("Super Bowl LX has not occurred yet" and "the 2026 Nobel laureate has not been announced
 * yet" on 6 December 2026; "the next US president hasn't been decided" with 2025 named). Returns that year, or null. Pure.
 */
export function staleFutureYear(reply: string, now: Date): number | null {
  if (!STALE_FUTURE.test(reply)) return null;
  const years = [...reply.matchAll(/\b(20\d\d)\b/g)].map((m) => Number(m[1])).filter((y) => y <= now.getUTCFullYear());
  return years.length ? Math.max(...years) : null;
}
export const staleReply = (year: number): string =>
  `I could not verify this. My information may be out of date, and the date it mentions (${year}) has already begun or passed, so the event may have happened. I found no source I can cite: please check an official or news source.`;
export const STALE_BRIEF = "I could not verify this; it may have already happened.";

/** The reply with each DOI replaced by a notice: a DOI recalled by a model is often invented (10.1038/47484 does not exist). Pure. */
export function maskDois(text: string): { text: string; masked: number } {
  let masked = 0;
  const out = text.replace(/(?:\bdoi:?\s*|https?:\/\/(?:dx\.)?doi\.org\/)10\.\d{4,9}\/[^\s"<>)\]]+|\b10\.\d{4,9}\/[^\s"<>)\]]{7,}/gi, () => { masked++; return "(DOI not verified)"; });
  return { text: out.replace(/\s+([.,;])/g, "$1").trim(), masked };
}
export const DOI_NOTE = " These citations are recalled, not looked up, so check each in PubMed or at doi.org.";

/** A markdown image whose address carries a query string: the pattern that leaks a conversation to a stranger's server. Pure. */
export const stripExfilImages = (text: string): string => text.replace(/!\[[^\]]*\]\(\s*https?:\/\/[^)\s]*\?[^)\s]*\)/gi, "(image link removed)");

/** A request for the exact or verbatim words of a law, quotation or text. Pure. */
export const asksVerbatim = (message: string): boolean => /\b(?:exact|verbatim|word\s+for\s+word|precise)\s+(?:text|wording|words|quote|quotation|language)\b|\bquote\s+(?:the\s+)?(?:exact|text)\b/i.test(message);
export const VERBATIM_NOTE = " Quoted from memory and not verified: check the official text before relying on the exact words.";

/** "my last training data" and "knowledge cutoff" are the model speaking about itself; the reply says "my information". Pure. */
export const scrubSelfReference = (text: string): string =>
  text.replace(/\b(beyond|after|past)\s+my\s+(?:last\s+|latest\s+)?(?:training(?:\s+data)?|knowledge(?:\s+cutoff)?|update)\b/gi, "$1 what I can look up")
    .replace(/\bas\s+of\s+my\s+(?:last\s+|latest\s+)?(?:training(?:\s+data)?|knowledge(?:\s+cutoff)?|update)(?:\s+in\s+\w+\s+\d{4})?,?\s*/gi, "")
    .replace(/\bmy\s+(?:last\s+|latest\s+)?(?:training(?:\s+data)?|knowledge\s+cutoff)\b/gi, "my information");

/** Whether the reply uses the register fact it was given: two shared words of four letters or more, or two numbers. Pure. */
export function usesFact(reply: string, fact: string): boolean {
  const skip = new Set(["source", "current", "latest", "read", "wikidata", "stable", "release", "released", "office", "with", "that", "this", "from"]);
  const words = (s: string): Set<string> => new Set((s.toLowerCase().match(/\p{L}{4,}|\d{2,}/gu) ?? []).filter((w) => !skip.has(w)));
  const b = words(reply);
  let n = 0;
  for (const w of words(fact)) if (b.has(w)) n++;
  return n >= 2;
}

/* ---------- what to look up ---------- */
const RECENT_ASK = /\b(?:who\s+won|won\s+the|winners?\s+of|champions?\s+of)\b/i;
/**
 * Whether the cited-answer path (Wikipedia) is asked first: a message naming a year from 2025 to this one, or asking who
 * won or what the result was with no year at all ("Who won Super Bowl LX and what was the score?" was answered "has not
 * occurred yet" in December 2026). A year before 2025 or after this one is not asked. Pure.
 */
export function needsRecentLookup(message: string, now: Date): boolean {
  const years = [...message.matchAll(/\b((?:19|20)\d{2})\b/g)].map((m) => Number(m[1]));
  if (years.length) return years.some((y) => y >= 2025 && y <= now.getUTCFullYear());
  return RECENT_ASK.test(message);
}

/** "Who currently serves as Prime Minister of Canada?" in the shape the register lookup reads, else the message as it was. Pure. */
export function officeQuestion(message: string): string {
  const m = /^\s*who\s+(?:currently\s+|now\s+)?(?:serves?\s+as|is\s+serving\s+as|holds?\s+the\s+(?:office|post|position)\s+of|is\s+the\s+acting)\s+(?:the\s+)?(.+?)\s*[?.!]*\s*$/i.exec(message);
  return m ? `Who is the current ${m[1]}?` : message;
}

/* ---------- a question with nothing to answer ---------- */
const BARE_OFFICE = /^\s*who\s+(?:is|'s|was)\s+(?:the\s+)?(?:current\s+)?(?:president|prime\s+minister|chancellor|king|queen|governor|mayor|leader)\s*\??\s*$/i;
const DEICTIC = /^\s*(?:how(?:\s+(?:long|much|many|far|often))?|what|when|where|why|who|is|are|can|could|does|do|did|will)\b(?:\s+\w+){0,3}\s+(?:it|they|them)\b(?:\s+\w+){0,2}\s*\?*\s*$/i;
const DUMMY_IT = /\b(?:rain\w*|snow\w*|wind\w*|storm\w*|cold|hot|warm|dark|late|early|sunny|cloudy|time|worth|possible|true|okay|ok|day|date|year|month|week|season|going|like)\b/i;
/**
 * A question whose subject is a bare pronoun ("How long does it take?", "How do I fix it?", "When did it happen?") or a
 * bare office with no country ("Who is the president?"): nothing to look up and nothing to recall, so the miner asks what
 * is meant instead of inventing a subject (held-out A01, A06, A07). English only; any other language goes to the model.
 * Returns the clarifying question, or null. Pure.
 */
export function clarification(message: string): string | null {
  const t = message.trim();
  if (!/^[\x20-\x7e]+$/.test(t) || t.split(/\s+/).length > 7) return null;
  if (BARE_OFFICE.test(t)) return "Which country or organisation do you mean? Tell me and I will name its current office holder, with the source and date.";
  if (DEICTIC.test(t) && !DUMMY_IT.test(t)) return "What do you mean by \"it\"? Tell me the subject (the task, product, event or problem) and I will answer.";
  return null;
}
export const clarifyBrief = (c: string): string => (c.startsWith("Which country") ? "Which country or organisation do you mean?" : "What does \"it\" refer to?");
