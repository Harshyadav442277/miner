/**
 * What /chat can answer when no model does. Groq's free plan is 100 requests a day per model, and an outage answered every
 * message with `upstream_unavailable` (8 of the 24 epochs 251-276 scored exactly 0, ranks 15 to 17: no answer at all). Two
 * kinds of message need no model: a sum, which is computed exactly and never spends a call, and a short question an
 * encyclopedia article answers, which is quoted with its article named. Anything else (advice, forecasts, writing tasks,
 * what is true today) stays an honest outage, except a "will X happen" question, nearly all this intent is asked (257 of 260
 * distinct messages of 20-26 December 2026): what a register or a recent report says of it is given, and no forecast is made.
 */
import { needsRecentLookup, shortBrief } from "./chat-claims";
import { chatEndMark, enoughWords, futureMarked, isForecast } from "./chat-guard";
import { officePhrase, releaseProduct } from "./currentfacts";
import { approvalParts, fdaExpansion } from "./fda";
import { citedAnswer, sentences } from "./qa";
import { hnStories, trialRecord, type TrialRecord } from "./web-registers";

export interface KeylessReply { reply: string; brief: string; reason: string; confidence: number; source: string; sources?: string[]; basis: "computed" | "reference" | "register"; [k: string]: unknown }

/**
 * Whether the message asks for what holds today, so the register lookup runs: a word for now, or a release or an office
 * holder asked about with no such word ("Who is the CEO of Nvidia?", "most recent version of Python"), unless it names a
 * past year. Only for a short message: a pasted document is not a lookup. Pure.
 */
export function asksCurrent(message: string, now: Date): boolean {
  if (message.length > 500) return false;
  if (/\b(?:current(?:ly)?|latest|newest|most\s+recent|now|today|incumbent|reigning)\b/i.test(message)) return true;
  const past = [...message.matchAll(/\b((?:19|20)\d{2})\b/g)].some((m) => Number(m[1]) < now.getUTCFullYear());
  return !past && (releaseProduct(message) !== null || officePhrase(message) !== null);
}

const NUM = "(-?\\d{1,12}(?:,\\d{3})*(?:\\.\\d{1,6})?)";
/** "/" and "-" need spaces: "What is 9/11?" and "What is 24/7?" are not divisions. */
const SUM = new RegExp(`^(?:what(?:['’]s|\\s+is)|how\\s+much\\s+is|calculate|compute|work\\s+out)?\\s*${NUM}\\s*(\\s\\/\\s|\\s[-−]\\s|[+*×÷]|\\sx\\s|times|plus|minus|multiplied\\s+by|divided\\s+by|(?:%|percent)\\s+of)\\s*${NUM}\\s*[=?.]*$`, "i");

/** A figure, an integer whole and a fraction to twelve digits, with thousands separators; `exact` is false when digits were dropped. */
function figure(v: number): { text: string; exact: boolean } {
  const r = Number.isSafeInteger(v) ? v : Number(v.toPrecision(12));
  const [whole, part] = Math.abs(r) < 1e-6 && r !== 0 ? [String(r), undefined] : r.toFixed(10).replace(/\.?0+$/, "").split(".");
  return { text: `${whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${part ? `.${part}` : ""}`, exact: Math.abs(r - v) <= Math.abs(v) * 1e-14 && (part?.length ?? 0) < 10 };
}

/** The answer to a message that is one sum of two numbers, or null. Pure. */
export function sumReply(message: string): KeylessReply | null {
  const m = message.trim().match(SUM);
  if (!m) return null;
  const a = Number(m[1]!.replace(/,/g, "")), b = Number(m[3]!.replace(/,/g, ""));
  const op = m[2]!.trim().toLowerCase().replace(/\s+/g, " ");
  const kind = /of$/.test(op) ? "% of" : /^(?:\/|÷|divided by)$/.test(op) ? "/" : /^(?:\+|plus)$/.test(op) ? "+" : /^(?:-|−|minus)$/.test(op) ? "-" : "×";
  if (kind === "/" && b === 0) return { reply: "Division by zero is undefined.", brief: "Division by zero is undefined.", reason: "Division by zero is undefined.", confidence: 0.99, source: "computed", basis: "computed" };
  const v = kind === "+" ? a + b : kind === "-" ? a - b : kind === "/" ? a / b : kind === "×" ? a * b : (a * b) / 100;
  if (!Number.isFinite(v) || Math.abs(v) > Number.MAX_SAFE_INTEGER) return null;
  const out = figure(v);
  const said = `${figure(a).text}${kind === "% of" ? "% of" : ` ${kind}`} ${figure(b).text} is ${out.exact ? "" : "about "}${out.text}.`;
  return { reply: said, brief: said, reason: said, confidence: 0.99, source: "computed exactly by the miner; no model was called", basis: "computed" };
}

const ASKS = /^(?:who|what|when|where|which|why|how)\b|^(?:define|explain|describe|tell\s+me\s+about)\s/i;
/** Advice, opinion, a person's own case, a writing task or several parts: no article answers these. */
const NOT_REFERENCE = /\b(?:i|i['’]m|me|my|mine|we|our|you|your|should|best|better|worst|recommend\w*|suggest\w*|tips?|ideas?|favou?rite|opinion|think|write|draft|compose|translate|summari[sz]e|code|script|function|poem|joke|story|versus|vs|difference|compare|pros|cons|steps?|step-by-step)\b/i;

/** Whether a message is one short question a reference article could answer. Pure. */
export function referenceQuestion(message: string, now: Date): boolean {
  const t = message.trim();
  if (t.length > 160 || !ASKS.test(t) || /[.?!]\s+\S|\n|["“”`{}<>]/.test(t) || /[^\x20-\x7e’‘–\u00c0-\u024f]/.test(t)) return false;
  // "tell me about" and "define" are ways to ask, not a personal case.
  if (NOT_REFERENCE.test(t.replace(/^tell\s+me\s+about\s/i, ""))) return false;
  return !asksCurrent(t, now) && !needsRecentLookup(t, now) && !isForecast(t, now) && !futureMarked(t, now);
}

/** The thing a definition question names: "What is photosynthesis?", "Who was Ada Lovelace?". Pure. */
export function definedThing(message: string): string | null {
  const m = message.trim().match(/^(?:(?:what|who)\s+(?:is|are|was|were)|define|explain|describe|tell\s+me\s+about)\s+(?:an?\s+|the\s+)?(.{2,80}?)\s*[?.]*$/i);
  return m && m[1]!.split(/\s+/).length <= 6 ? m[1]! : null;
}

const HEADERS = { accept: "application/json", "user-agent": "livecert-miner/1.0 (+https://miner-wine.vercel.app)" };

/** The article Wikipedia itself keeps under this title or redirects it to; never a disambiguation page or a near title. */
async function article(title: string, ms: number): Promise<{ title: string; url: string; text: string } | null> {
  const name = title.charAt(0).toUpperCase() + title.slice(1).replace(/\s+/g, "_");
  const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(name)}?redirect=true`, { headers: HEADERS, signal: AbortSignal.timeout(ms) });
  if (!r.ok) return null;
  const j = (await r.json()) as { type?: string; title?: string; extract?: string; content_urls?: { desktop?: { page?: string } } };
  // "Capital of France" redirects to a list, whose introduction describes the list.
  if (j.type !== "standard" || !j.title || !j.extract || /^(?:List|Lists|Outline|Index) of\b/.test(j.title)) return null;
  return { title: j.title, url: j.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(j.title.replace(/ /g, "_"))}`, text: j.extract };
}

/** The first sentence as a brief of at most 80 characters, without its bracketed notes. */
function briefOf(sentence: string): string {
  const s = sentence.replace(/\s*\([^()]*\)/g, "").replace(/\s+/g, " ").trim();
  return s.length <= 80 ? chatEndMark(s) : chatEndMark(shortBrief(s));
}

const ASKS_REASON = /^(?:why|how\s+(?:do|does|did|can|come|is|are))\b|^(?:explain|describe|tell\s+me)\s+(?:why|how)\b/i;
const CAUSE = /\b(?:because|due to|owing to|caus(?:e|es|ed|ing)|as a result|results? (?:in|from)|which is why|the reason)\b/i;
const FILLER = new Set("why how do does did can come is are was were the a an of on in to at it its be explain describe tell me so and or".split(" "));

/**
 * Whether a quoted passage can answer a why or how question: it gives a cause and names everything the question does. With
 * no model, "Why does ice float on water?" was answered with the definition of ice (production 2026-12-30). Pure.
 */
export function explains(text: string, question: string): boolean {
  if (!ASKS_REASON.test(question.trim())) return true;
  const said = text.toLowerCase();
  const named = (question.toLowerCase().match(/[\p{L}\d]+/gu) ?? []).filter((w) => !FILLER.has(w));
  return CAUSE.test(said) && named.every((w) => said.includes(w.length > 4 ? w.slice(0, w.length - 1) : w));
}

/** A sourced reply without a model, or null when no article answers the message or none could be read. */
export async function referenceReply(message: string, now: Date, ms: number): Promise<KeylessReply | null> {
  if (ms < 1_000 || !referenceQuestion(message, now)) return null;
  const until = Date.now() + ms;
  const built = (text: string, title: string, url: string, confidence: number): KeylessReply | null => {
    const brief = briefOf(sentences(text)[0] ?? "");
    if (!enoughWords(brief)) return null;
    const reply = `${text} Source: Wikipedia, "${title}" (CC BY-SA 4.0).`;
    return { reply, brief, reason: reply, confidence, source: "Wikipedia, quoted; no language model was available", sources: [url], basis: "reference" };
  };
  const thing = definedThing(message);
  if (thing) {
    const a = await article(thing, Math.min(3_000, ms)).catch(() => null);
    const out = a && built(sentences(a.text).slice(0, 2).join(" "), a.title, a.url, 0.7);
    if (out) return out;
  }
  const left = until - Date.now();
  if (left < 1_000) return null;
  const r = await Promise.race([citedAnswer(message).catch(() => null), new Promise<null>((done) => { setTimeout(() => done(null), left).unref?.(); })]);
  if (!r || r.verdict !== "answered" || r.method !== "extracted_from_sources") return null;
  const quoted = r.reason.match(/^From Wikipedia's "(.+?)": "(.+)" \[(\d+)\]/);
  const cite = quoted && r.citations?.find((c) => c.n === Number(quoted[3]));
  return quoted && cite?.url && explains(quoted[2]!, message) ? built(quoted[2]!, quoted[1]!, cite.url, 0.5) : null;
}

/** A trial's record in one line of at most 240 characters, for the model: its status, date and results. Pure. */
export const trialFact = (t: TrialRecord): string => `ClinicalTrials.gov: ${t.reason.replace(/^[^:]*: /, "").replace(/, "[^"]*",/, "").split(", per ClinicalTrials.gov")[0]}.`.slice(0, 240);

/** What the FDA's register or ClinicalTrials.gov says of a drug a "will X happen" question names, as a fact line; null when nothing. */
export async function willFact(message: string): Promise<string | null> {
  const [more, trial] = await Promise.all([fdaExpansion(message).catch(() => null), trialRecord(message).catch(() => null)]);
  return more ? `FDA Drugs@FDA (openFDA): ${more.brief}` : trial ? trialFact(trial) : null;
}

/**
 * The reply to "will X happen?" when no model answered: the register's fact, or the newest reports of its subject, after a plain
 * "Uncertain". Null when neither is found, so the outage is still reported as one.
 */
export async function willReply(message: string, fact: string | null, ms: number): Promise<KeylessReply | null> {
  const note = "No language model was available, so no forecast is made.";
  if (fact) {
    const a = approvalParts(fact);
    const said = fact.replace(/^[^:]{3,40}: /, "").replace(/;\s*marketing status [^.]+/, "");
    const from = /^FDA/.test(fact) ? "FDA Drugs@FDA register" : "ClinicalTrials.gov";
    const lead = a ? `Already approved: ${said}` : `Uncertain. ${said}`;
    return { reply: `${lead} ${note} Source: ${from}.`, brief: briefOf(a ? `${a.brand} is already FDA-approved.` : said), reason: `${lead} ${note} Source: ${from}.`,
      confidence: a ? 0.8 : 0.6, source: `${from}; no language model was available`, sources: a ? [a.url] : [], basis: "register" };
  }
  if (ms < 1_000) return null;
  const stories = await hnStories(message);
  const s = stories?.[0];
  if (!s?.url) return null;
  const on = new Date(s.published!).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const reply = `Uncertain. The most recent report found on this is "${s.title}" (${s.source}, ${on}), which does not settle whether it will happen. ${note}`;
  return { reply, brief: "Uncertain: recent reports do not settle whether it will happen.", reason: reply, confidence: 0.4,
    source: "Hacker News search, headline only; no language model was available", sources: stories!.map((x) => x.url!).filter(Boolean), basis: "reference" };
}

const DATED = /\b(?:today|tonight|tomorrow|yesterday|now|date|day|time|year|month|week|recent(?:ly)?|still|yet|price|rate|weather|news|alive|age|old)\b/i;
/**
 * How long Vercel's CDN may keep a chat answer: a day for one that does not depend on when it was asked, so the same message
 * does not spend a second model call on another instance. Null for a forecast, a fact read today, a reply that could not be
 * verified, an outage, or a message or reply that touches on time. Pure.
 */
export function chatMaxAge(message: string, status: number, body: unknown, now = new Date()): string | null {
  const b = body as { error?: unknown; verdict?: unknown; basis?: unknown; reply?: unknown; confidence?: unknown } | null;
  if (status !== 200 || !b || typeof b !== "object" || b.error || b.verdict || typeof b.reply !== "string" || !message.trim()) return null;
  if (b.basis === "computed") return "max-age=86400";
  if (b.basis !== "model" || typeof b.confidence !== "number" || b.confidence < 0.7) return null;
  if (DATED.test(message) || asksCurrent(message, now) || needsRecentLookup(message, now) || futureMarked(message, now)) return null;
  return new RegExp(`\\b(?:today|currently|as of|${now.getUTCFullYear()}|${now.getUTCFullYear() - 1})\\b`, "i").test(b.reply) ? null : "max-age=86400";
}
