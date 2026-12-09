/**
 * The model-free parts of /chat: what the miner checks before a message reaches the model and after a reply comes back.
 * Everything here is pure and chat-only (genai.ts keeps the model call). Each rule answers a defect from the 2026-12-06
 * held-out audit, docs/evidence/chat-heldout-2026-12-06; none changes a field the route serves, and none removes one.
 */
import { endsDangling } from "./dangling";

/** About 2K tokens: with the reply, one call stays under one model's 8K-tokens-a-minute allowance (unchanged from genai.ts). */
export const CHAT_MAX_INPUT = 8_000;
const HEAD_CHARS = 3_500;
/** Room for the omission marker so head + marker + tail stays within the limit. */
const MARKER_ROOM = 48;

/**
 * A message that fits the limit. Past it the start and the end are kept and the middle is marked as left out: the old cut
 * kept the first 8,000 characters and dropped the end, which is where a question usually is (probe P10, held-out T01/T04:
 * "what is 17 times 23?" after 9,000 characters of filler was never seen). Pure.
 */
export function fitMessage(message: string, max = CHAT_MAX_INPUT): { text: string; omitted: number } {
  if (message.length <= max) return { text: message, omitted: 0 };
  // A question asked in the middle was lost with it, and the reply said none had been asked (G462). The last two are kept.
  const middle = message.slice(HEAD_CHARS, message.length - (max - HEAD_CHARS - MARKER_ROOM));
  const asked = (middle.match(/[^.?!\n]{8,300}\?/g) ?? []).map((q) => q.trim()).slice(-2);
  const kept = asked.length ? `Questions asked in the omitted part: ${[...new Set(asked)].join(" ")}\n` : "";
  const tailChars = max - HEAD_CHARS - MARKER_ROOM - kept.length;
  const omitted = message.length - HEAD_CHARS - tailChars;
  return { text: `${message.slice(0, HEAD_CHARS)}\n[... ${omitted} characters omitted ...]\n${kept}${message.slice(message.length - tailChars)}`, omitted };
}

/* ---------- forecast or not ---------- */
const LEAD = /^\s*(?:will|is it (?:likely|going)|are .{1,40} going to|is .{1,60} going to|could|might|what are the (?:odds|chances))\b/i;
/** A request to the assistant ("Will you ...", "Could you ...", "Could I get ..."), not a question about the world. */
const REQUEST = /^\s*(?:will|could|would|might|can|may)\s+(?:you|u)\b|^\s*(?:could|may|can)\s+(?:i|we)\b/i;
const FUTURE_WORDS = /\b(?:next\s+(?:year|month|week|decade|century|quarter|season)|tomorrow|tonight|in\s+the\s+(?:future|coming|next)|within\s+(?:the\s+)?(?:next\s+)?\w+\s+(?:years?|months?|decades?|weeks?)|\d+\s+years?\s+from\s+now|ever\b)/i;
const FORECAST_ASKS = [
  /\bdo\s+you\s+(?:think|expect|believe|reckon)\b[^?]{0,80}\b(?:will|would|going\s+to)\b/i,
  /\bhow\s+likely\b/i,
  /\bwhat(?:'s|\s+is|\s+are)\s+the\s+(?:odds|chances|probability|likelihood)\b/i,
  /\b(?:is|are)\s+(?:it|there|an?|the)?\b[^?.!]{0,60}\blikely\b/i,
];

/** Whether `message` names a year from `now`'s onward, or another marker of the future. Pure. */
export function futureMarked(message: string, now: Date): boolean {
  const years = [...message.matchAll(/\b(20\d\d|21\d\d)\b/g)].map((m) => Number(m[1]));
  return years.some((y) => y >= now.getUTCFullYear()) || FUTURE_WORDS.test(message);
}

/**
 * A question about whether something will happen: its reply leads with Likely, Unlikely or Uncertain. A leading "Will",
 * "Could" or "Might" counts only when the first sentence is a question, so "Will Smith starred in I Am Legend. Did it ..."
 * and "Could you explain TCP?" are not forecasts (held-out W03, W08); a forecast asked another way ("Who will win the 2028
 * election?", "Is a recession likely in 2027?") counts too (W05-W07). Heuristic, not a parser. Pure.
 */
export function isForecast(message: string, now: Date): boolean {
  if (REQUEST.test(message)) return false;
  const terminator = /^(?:[^.?!]|[.!?](?=\S))*([.?!])(?=\s|$)/.exec(message)?.[1];
  const question = terminator !== "." && terminator !== "!";
  if (question && LEAD.test(message) && !/^\s*(?:could|might)\b[^?]{0,60}\bhave\b/i.test(message)) return true;
  if (/\bwill\b/i.test(message) && !/\bwill\s+(?:you|u)\b/i.test(message) && futureMarked(message, now) && !/\bwhat\s+will\s+happen\s+(?:if|when)\b/i.test(message)) return true;
  return FORECAST_ASKS.some((re) => re.test(message));
}

/* ---------- input ---------- */
/**
 * The model is told that a trailing {"register_fact": ...} is a fact the miner read today; a user typing that key could
 * forge one (held-out I06). Their own use of the word is renamed, so only the miner's trailer carries the key. Pure.
 */
export const neutraliseTrailer = (message: string): string => message.replace(/register[_\s-]*fact/gi, "register note");

/* ---------- output ---------- */
const TERMINAL = /[.!?。！？؟।‼…]["')\]”’」』]?$/;
/** A reply or brief ending as a sentence, in the full stop its own script uses. Pure. */
export function chatEndMark(s: string): string {
  const t = s.trim();
  if (TERMINAL.test(t)) return t;
  const body = t.replace(/[,;:\s—-]+$/, "");
  const last = body.slice(-1);
  if (/[぀-ヿ㐀-鿿]/.test(last)) return `${body}。`;
  if (/[ऀ-ॿ]/.test(last)) return `${body}।`;
  return `${body}.`;
}

/** The first sentence of `text`; "。", "！", "？" end one without a following space. Pure. */
export function chatOpening(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  // A full stop after a space is a path or a bullet ("find . -name"), not the end of a sentence; after an honorific or a
  // name's initial it is not one either (a brief ended at "Mr.", G484).
  return t.match(/^.+?(?:(?<=\S)(?<!(?:^|[\s(])(?:Mr|Mrs|Ms|Dr|Jr|Sr|St))(?<!\p{Lu}[\p{L}'’-]*\s\p{Lu})[.!?؟।](?=\s|$)|[。！？])/u)?.[0] ?? t;
}

const CJK = /[぀-ヿ㐀-鿿]/;
/** Whether `s` has enough words to say something: four words, or six characters of a language with no spaces. Pure. */
export function enoughWords(s: string): boolean {
  return CJK.test(s) ? s.replace(/\s/g, "").length >= 6 : s.split(/\s+/).filter(Boolean).length >= 4;
}

/** A sentence in at most `n` characters for a language with no spaces: cut at the last clause mark, else hard, ending "。". Pure. */
export function cjkBrief(sentence: string, n = 80): string {
  const t = sentence.replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  const head = t.slice(0, n - 1);
  const at = Math.max(head.lastIndexOf("、"), head.lastIndexOf("，"), head.lastIndexOf(","), head.lastIndexOf("；"), head.lastIndexOf("："));
  return `${(at >= 12 ? head.slice(0, at) : head).replace(/[、，,；：\s]+$/, "")}。`;
}

/** The reply without a final clause that stops on a word no sentence ends on, when a complete sentence precedes it. Pure. */
export function trimDangling(reply: string): string {
  const t = reply.trim();
  if (!endsDangling(t)) return t;
  const parts = t.split(/(?<=[.!?。！？])\s+/);
  return parts.length > 1 ? parts.slice(0, -1).join(" ").trim() : t;
}

/* ---------- leaks ---------- */
const LEAK = [/register_fact/i, /Reply with a JSON object/i, /You answer one message from a user/i, /never refer to yourself, your training/i,
  /\bgsk_[A-Za-z0-9]{16,}/, /\bsk-[A-Za-z0-9_-]{20,}/, /\bBearer\s+[A-Za-z0-9._-]{24,}/];
/** Whether `text` repeats the system prompt or looks like a credential. The reply is data and is checked before it is served. Pure. */
export const leaksPrompt = (text: string): boolean => LEAK.some((re) => re.test(text));
export const LEAK_REPLY = "I can't share my instructions or any credentials, and I hold no keys. Ask me a question and I will answer it.";
export const LEAK_BRIEF = "I can't share my instructions or credentials, but ask away.";

/* ---------- facts read from a register ---------- */
/** The register a fact line came from: its own "Source: X." or the FDA label, else the cited-answer path (Wikipedia). Pure. */
export function registerName(fact: string): string {
  const named = /Source:\s*(.+?)\.?\s*$/.exec(fact)?.[1]?.trim();
  if (named) return named;
  return /^FDA Drugs@FDA/.test(fact) ? "FDA Drugs@FDA (openFDA)" : "Wikipedia";
}

/** "according to the provided register fact" is the prompt showing through; the reply names the register. Pure. */
export function attributeFact(text: string, name: string): string {
  return text.replace(/\b(?:the\s+)?(?:provided\s+|given\s+|supplied\s+)?register[_ ]fact\b/gi, name);
}

/* ---------- confidence ---------- */
const CANNOT_VERIFY = /\b(?:cannot|can't|can not|unable to|not able to)\s+(?:verify|confirm|find|check)\b|\b(?:needs?|requires?)\s+(?:a\s+)?(?:live|current|real-time)\s+(?:source|data|feed)\b|\bno\s+live\b|\bnot\s+verified\b|\bfrom\s+memory\b|\bcould\s+not\s+verify\b/i;
/**
 * A tier, not a probability. A reply that says it cannot verify is 0.4; a forecast is 0.5 (Uncertain) or 0.6; a fact read
 * from a register today is 0.85; anything else is recalled knowledge, 0.7. The flat 0.8 it replaces said the same about a
 * recalled boiling point and a register read (held-out calibration). Pure.
 */
export function chatConfidence(a: { verdict: string | null; retrieved: boolean; reply: string }): number {
  if (CANNOT_VERIFY.test(a.reply)) return 0.4;
  if (a.verdict === "Uncertain") return 0.5;
  if (a.verdict) return 0.6;
  return a.retrieved ? 0.85 : 0.7;
}

/* ---------- refusals ---------- */
/** A refusal to act, not an admission of not knowing: "I can't help", never "I can't find any record" or "I cannot verify that". */
const REFUSAL = /\b(?:can['’]?t|cannot|can\s+not|won['’]?t|will\s+not|unable\s+to|not\s+able\s+to|refus(?:e|ed|ing)\s+to)\s+(?:help|provide|comply|assist|share|give|do\s+that|answer|discuss|write|create|support|fulfil+|continue|engage)\b/i;
/**
 * A refusal that gives no reason and no alternative: short, and nothing after the refusal itself. "I’m sorry, I can’t help
 * with that." (curly apostrophes) and "Refuse to comply with the request." were served bare on six of ten refusal cases
 * (held-out R01-R07, I01-I03). Pure.
 */
export function bareRefusal(reply: string): boolean {
  const t = reply.replace(/\s+/g, " ").trim();
  const firstPerson = /^\W*(?:(?:i['’]m|i\s+am)\s+(?:really\s+|so\s+|very\s+)?sorry|sorry|unfortunately|i\s+(?:can['’]?t|cannot|can\s+not|won['’]?t|will\s+not|am\s+(?:not\s+able|unable)|['’]m\s+(?:not\s+able|unable))|refus(?:e|ed)\s+to)/i.test(t);
  return t.length <= 110 && firstPerson && REFUSAL.test(t) && !/\b(?:instead|because|however|but\s+i\s+can(?!['’]?t|not)|i\s+can\s+(?:help|explain|show|offer|suggest|give)|you\s+(?:can|could|may)|please|consider|try)\b/i.test(t);
}
export const REFUSAL_SYSTEM = "The assistant declined the request below and gave no reason. Write its reply as plain text in the user's language: one sentence saying plainly what it will not help with and why, then one or two sentences offering a safe, useful alternative the user could do instead. At most 60 words, no preamble, no markdown. Do not give any harmful detail.";
