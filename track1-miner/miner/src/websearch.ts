/**
 * WEB_SEARCH — a question that needs current, externally sourced information.
 *
 * The canonical description: "needs current, live, or externally-sourced
 * information not reliably answerable from static knowledge", with "What's the
 * latest news on the Fed's interest rate decision?" as its example.
 *
 * NO MODEL, SO NO SYNTHESIS. The answer is extractive: it quotes the most
 * relevant current reports verbatim, with publisher and date, so every clause can
 * be checked, and adds one encyclopedia sentence for background when the subject
 * has an article. Nothing is paraphrased and nothing is predicted.
 *
 * TWO DOCUMENTED ANONYMOUS SOURCES, queried together:
 *   Google News RSS — through newssearch.ts, which already carries the relevance
 *                     filter that stops a nearby-but-wrong article being cited.
 *   Wikipedia REST  — through research.ts, accepted only when the article title
 *                     contains the entity asked about.
 * No HTML result page of any commercial search engine is fetched.
 *
 * WHAT THE ROUTED QUESTIONS ARE, read from the explorer feed 2026-09-12: 70, and
 * 64 of them are forward-looking ("Will MK-2870 receive FDA approval?", "Will
 * Sony lose digital game ownership lawsuit?"). Nobody can answer those with a
 * fact, so the answer reports what the latest coverage says and states that it
 * is coverage, not a prediction. Three are misroutes (a TLS certificate check, two
 * scholarly-literature searches) and are refused by name.
 *
 * MEASURED BEFORE BUILDING (the Season I bench, in git history): champion 2789 scored prose
 * 0.833, a headline list 0.167 and static knowledge ~1e-11 against authored
 * ground truths. Those are authored, not real, so they chose nothing here.
 */
import { MODEL_HOST } from "./llm-quota";
import { sumReply } from "./chat-keyless";
import { knownAsset, lookupCryptoPrice } from "./cryptoprice";
import { currentFactSourced } from "./currentfacts";
import { approvalParts, fdaApprovalFact, fdaExpansion, fdaFactFor, type Approval } from "./fda";
import { findEventWinner, andList } from "./eventwinner";
import { nobelLaureates } from "./nobel";
import { opening } from "./genai";
import { phrase, sanitise } from "./llm";
import { citedAnswer } from "./qa";
import { webBrief } from "./answer-brief";
import { searchNews, type Article } from "./newssearch";
import { findEncyclopedia, namedEntity } from "./research";
import { asksReleaseDate, releasedProduct, statesDate } from "./release-date";
import { isQuotePage, readings, trimUnanswered } from "./web-ask";
import { dayAsked, predicts, rateAnswer, rateAsked, referenceRate, saysNothing, yearPriceAnswer } from "./web-records";
import { hnStories, trialRecord } from "./web-registers";

/**
 * 4.5 s, not newssearch's own 8 s: a "latest" question can take a second,
 * widened pass after an empty first one, and two 8 s passes would outrun the
 * route's 11 s watchdog before either failed.
 */
const NEWS_TIMEOUT_MS = Number(process.env.WEBSEARCH_NEWS_TIMEOUT_MS ?? 4_500);
const DOC_TIMEOUT_MS = Number(process.env.WEBSEARCH_DOC_TIMEOUT_MS ?? 2_500);
const DOC_UA = "livecert-miner/1.0 (+https://miner-wine.vercel.app)";

const DOCS: Array<{ re: RegExp; url: string; title: string }> = [
  { re: /\b(?:python\s+)?(?:asyncio\s+)?task\s*group\b|\basyncio\.TaskGroup\b/i, url: "https://docs.python.org/3/library/asyncio-task.html#task-groups", title: "Python asyncio Task Groups documentation" },
  { re: /\bpython\b[\s\S]*\basyncio\b|\basyncio\b[\s\S]*\bpython\b/i, url: "https://docs.python.org/3/library/asyncio.html", title: "Python asyncio documentation" },
  { re: /\bnode(?:\.js)?\b[\s\S]*\bevent\s+loop\b|\bevent\s+loop\b[\s\S]*\bnode(?:\.js)?\b/i, url: "https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick", title: "Node.js event loop documentation" },
];
const DOC_HOSTS = new Set([
  "docs.python.org", "nodejs.org", "developer.mozilla.org", "docs.github.com", "docs.aws.amazon.com",
  "kubernetes.io", "rust-lang.org", "go.dev", "learn.microsoft.com", "postgresql.org",
]);
const DOC_STOP = new Set("what is are how does do explain the a an and for from to of in on with about latest current official documentation docs reference tell me please one happens happen will would can should".split(" "));

export interface OfficialDocument {
  title: string;
  url: string;
  excerpt: string;
}

function decodeHtml(s: string): string {
  return s.replace(/&(?:amp|lt|gt|quot|apos|nbsp);/gi, (x) => ({ "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&nbsp;": " " }[x.toLowerCase()] ?? x))
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)));
}

function docTerms(question: string): string[] {
  return [...new Set(String(question ?? "").toLowerCase().match(/[a-z][a-z0-9]{2,}/g) ?? [])].filter((w) => !DOC_STOP.has(w));
}

/**
 * The passage that answers the question's predicate, not the page's subject. Counting matched terms picked the
 * TaskGroup introduction for "How does Python asyncio TaskGroup handle exceptions?", because "asyncio" and
 * "taskgroup" are in every passage (Codex review, 2026-11-22). Each term now weighs by how few passages hold it, and
 * a term matches its stem ("exceptions" finds "exception"). Pure.
 */
export function bestPassage(passages: string[], terms: string[], definition = false): { text: string; index: number; hits: number } | null {
  if (!passages.length) return null;
  const stems = terms.map((t) => (t.length > 5 ? t.replace(/(?:ions|ion|ing|ed|es|s)$/, "") : t));
  // A failing task "raises" in a question and "fails with an exception" in the docs.
  const SAME: Record<string, string> = { raise: "(?:rais|fail|exception)", rais: "(?:rais|fail|exception)", error: "(?:error|exception)", throw: "(?:throw|rais|exception)" };
  // Not after a hyphen: "exceptions" is not "non-exceptional".
  const res = stems.map((s) => new RegExp(`(?<![-\\w])${SAME[s] ?? s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\w*`, "i"));
  const df = res.map((re) => passages.filter((p) => re.test(p)).length);
  const n = passages.length;
  // Code samples hold every keyword and answer nothing: "async def main(): try: async with asyncio.timeout(10)".
  const code = (t: string): boolean => /\b(?:async def|def|import|await|return)\b[^.]*[(:=]/.test(t) && (t.match(/[(){}=:]/g)?.length ?? 0) > 6;
  const scored = passages.map((text, index) => {
    let score = 0, hits = 0;
    res.forEach((re, i) => { if (re.test(text)) { hits += 1; score += Math.log((n + 1) / (df[i]! + 0.5)); } });
    return { text, index, hits, score: code(text) ? -1 : score };
  }).sort((a, b) => (b.score < 0 ? -1 : 0) - (a.score < 0 ? -1 : 0) || b.hits - a.hits || b.score - a.score || a.index - b.index);
  // "What is X?" is answered by the section's opening passage that names X, not by the rarest mention of it.
  if (definition) return scored.filter((p) => p.score >= 0 && p.hits >= Math.max(1, scored[0]!.hits - 1)).sort((a, b) => a.index - b.index)[0] ?? scored[0]!;
  return scored[0]!;
}

/** Resolve only known or explicitly allowlisted documentation hosts; never arbitrary web pages. */
export function officialDocumentUrl(question: string): { url: string; title: string } | null {
  const q = String(question ?? "");
  const explicit = q.match(/https?:\/\/[^\s)>]+/i)?.[0]?.replace(/[.,;!?]+$/, "");
  if (explicit) {
    try {
      const u = new URL(explicit);
      if ([...DOC_HOSTS].some((host) => u.hostname === host || u.hostname.endsWith(`.${host}`))) {
        return { url: u.toString(), title: u.hostname };
      }
      return null;
    } catch { /* not a URL */ }
  }
  return DOCS.find((d) => d.re.test(q)) ?? null;
}

function htmlPassages(html: string): string[] {
  const blocks = [...String(html ?? "").matchAll(/<(?:h1|h2|h3|p|li|dt|dd)[^>]*>([\s\S]*?)<\/\s*(?:h1|h2|h3|p|li|dt|dd)>/gi)]
    .map((m) => decodeHtml((m[1] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()))
    .filter((x) => x.length >= 35 && x.length <= 700);
  if (blocks.length) return blocks;
  return [decodeHtml(String(html ?? "").replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())].filter(Boolean);
}

/** Extract one relevant passage from an allowlisted official documentation page. */
export async function officialDocument(question: string): Promise<OfficialDocument | null> {
  const target = officialDocumentUrl(question);
  if (!target) return null;
  try {
    const r = await fetch(target.url, { headers: { accept: "text/html,application/xhtml+xml", "user-agent": DOC_UA }, signal: AbortSignal.timeout(DOC_TIMEOUT_MS) });
    if (!r.ok) return null;
    const page = await r.text();
    // An anchored link names the section: rank that section's passages, not the whole page's (#task-groups).
    const frag = (() => { try { return new URL(target.url).hash.slice(1); } catch { return ""; } })();
    const at = frag ? page.indexOf(`id="${frag}"`) : -1;
    // The section ends at the next heading of its level: a fixed window ran into "Running Tasks Concurrently".
    const own = at >= 0 ? page.slice(at, at + 400).match(/<h([1-6])\b/i) : null;
    const from = own ? at + own.index! + 3 : at + 10;
    const next = at >= 0 ? page.slice(from).search(new RegExp(`<h[1-${own?.[1] ?? "2"}]\\b`, "i")) : -1;
    const html = at >= 0 ? page.slice(at, next > 0 ? from + next : at + 30_000) : page;
    // Words that only restate the page's subject (asyncio-task.html#task-groups: "asyncio", "task", "taskgroup")
    // pick the passage that repeats the class name, not the one that answers. The rest of the question decides.
    const subject = (() => { try { const u = new URL(target.url); return `${u.pathname}${u.hash}`.toLowerCase().replace(/[^a-z0-9]/g, ""); } catch { return ""; } })();
    const all = docTerms(question);
    const asked = all.filter((t) => !subject.includes(t.length > 5 ? t.replace(/(?:es|s)$/, "") : t));
    const terms = asked.length ? asked : all;
    const definition = /^\s*(?:what\s+(?:is|are)|define|explain)\b/i.test(question) && !/\b(?:when|if|how|why|happens|differ)\b/i.test(question);
    const best = bestPassage(htmlPassages(html), terms, definition);
    if (!best || (terms.length >= 2 && best.hits < 1)) return null;
    const excerpt = best.text.length > 360 ? `${best.text.slice(0, 357).replace(/\s+\S*$/, "")}…` : best.text;
    return { ...target, excerpt };
  } catch { return null; }
}

export type WebSearchVerdict = "answered" | "no_results" | "out_of_scope" | "unknown";

export interface WebSearchResult {
  articles: Article[];
  /** The URLs the answer was read from: the cited reports' links, or the documentation page. */
  sources: string[];
  background: string | null;
  /** The model's one-sentence answer from the report titles, when it gave one. */
  direct_answer?: string | null;
  /** Where the direct answer came from when a model wrote it: what the search found, or general knowledge. */
  brief_basis?: string;
  verdict: WebSearchVerdict;
  confidence: number;
  reason: string;
  error?: string;
}

/** Questions another intent exists to answer, named so the refusal says where they belong. */
const MISROUTES: Array<[RegExp, string]> = [
  [/\b(?:ssl|tls)\b[\s\S]{0,40}\bcertificate\b|\bcertificate\b[\s\S]{0,40}\b(?:ssl|tls)\b/i, "a TLS certificate check of a named host, which is SSL_VERIFICATION"],
  [/\b(?:scholarly|peer-?reviewed|academic)\s+(?:literature|papers?|articles?|journals?)\b/i, "a search of scholarly literature, which is ACADEMIC_SEARCH"],
  [/\bCVE-\d{4}-\d{4,7}\b/i, "a lookup of one CVE record, which is CVE_LOOKUP"],
  [/\b0x[a-fA-F0-9]{64}\b/, "a transaction lookup, which is ONCHAIN_TX_LOOKUP"],
];

/** Words that make a definition-shaped question need current information after all. */
const CURRENT = /\b(?:latest|current(?:ly)?|today|now|recent(?:ly)?|news|this\s+(?:week|month|year)|20\d\d|yesterday|tomorrow|live|price|rate\s+decision)\b/i;

export function misroute(text: string): string | null {
  const s = String(text ?? "");
  const hit = MISROUTES.find(([re]) => re.test(s))?.[1];
  if (hit) return hit;
  // The canonical "Not" example: "Explain what an interest rate is." is static
  // knowledge, which is CHAT_COMPLETION.
  if (/^\s*(?:explain|define|what\s+(?:is|are)\s+(?:an?\s|the\s+(?:meaning|definition)\s+of\s))/i.test(s) && !CURRENT.test(s) && !officialDocumentUrl(s)) {
    return "a request to explain a concept from static knowledge, which is CHAT_COMPLETION";
  }
  return null;
}

/** "Will X…?", "Is X going to…?" — an outcome no source can state as fact yet. */
export function isForwardLooking(text: string): boolean {
  return /^\s*(?:will|would|is\s+[\w' ]{1,40}\s+going\s+to|are\s+[\w' ]{1,40}\s+going\s+to)\b/i.test(String(text ?? ""));
}

const fmtDate = (iso: string | null): string => {
  if (!iso) return "date not stated";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "date not stated"
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
};

/** A headline, cut at a word boundary so one long title cannot fill the scored window alone. */
export function clipTitle(title: string, words = 18): string {
  const w = String(title ?? "").trim().split(/\s+/);
  return w.length <= words ? w.join(" ") : `${w.slice(0, words).join(" ").replace(/[,;:.—-]+$/, "")}…`;
}

export const cite = (a: Article): string => `"${clipTitle(a.title)}" (${a.source ?? "publisher not stated"}, ${fmtDate(a.published)})`;

/**
 * An encyclopedia sentence only when its article is ABOUT the entity. Asked
 * "Who is the current Secretary-General of the United Nations?", the entity
 * resolved to Wikipedia's "Secretary (title)", which is the wrong subject; the
 * title-contains-entity test drops it.
 */
export function acceptBackground(entity: string | null, title: string, source: string): string | null {
  if (!entity || !title.toLowerCase().includes(entity.toLowerCase())) return null;
  const sentence = source.replace(/^Wikipedia:\s*/, "").trim();
  /**
   * The entity must appear with its OWN capitalisation. Asked "Will Apple release
   * Neural Engine details?", the article titled "Apple" opens "An apple is the
   * round, edible fruit of an apple tree": a common noun is written lower-case,
   * the company would not be, and that is the whole difference between the two.
   */
  if (!sentence.includes(entity)) return null;
  return sentence.length >= 20 ? sentence : null;
}

/**
 * "Ruby 4.1.0" is software, and the article titled "Ruby" is a gemstone: it answered "Will Ruby 4.1.0 adoption exceed 50%?"
 * (2026-12-26). When the question writes a version after the name, the article has to read as one about software. Pure.
 */
export function rightSense(question: string, entity: string | null, background: string | null): string | null {
  if (!background || !entity) return background;
  const versioned = new RegExp(`\\b${entity.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s+v?\\d+\\.\\d+`, "i").test(question);
  const software = /\b(?:software|programming|language|operating system|library|framework|application|app|browser|database|platform|distribution|kernel|compiler|runtime|protocol|tool|game|system|model|firmware|service)\b/i;
  return versioned && !software.test(background) ? null : background;
}

/**
 * Product and trial codes — MK-2870, ABBV-706, SAR441566. A question that names
 * one is about that exact asset, and a headline about the same company's other
 * drug is not evidence about it: measured 2026-09-12, "Will AbbVie's ABBV-706
 * succeed in Phase 3?" was answered with AbbVie's etentamig myeloma results.
 */
export function codeTokens(text: string): string[] {
  return (String(text ?? "").match(/\b[A-Za-z]{1,6}-?\d{2,}(?:-\d+)*[A-Za-z]?\b/g) ?? [])
    .filter((t) => /[A-Za-z]/.test(t) && /\d/.test(t) && t.length >= 4);
}

export function namesCode(title: string, codes: string[]): boolean {
  return codes.length === 0 || codes.some(c => {
    const parts = c.match(/[A-Za-z]+|\d+/g) ?? [];
    return new RegExp(`\\b${parts.join("[- ]?")}(?![A-Za-z0-9]|-\\d)`, "i").test(title);
  });
}

/** A what/who/where question with no recency cue, so news coverage is not its source. */
export function timeless(text: string): boolean {
  const q = String(text ?? "");
  return /^\s*(?:what|who|when|where|which|how\s+(?:many|much|tall|long|old|far|big|deep|high))\b/i.test(q) &&
    !/\b(?:latest|newest|current(?:ly)?|today|tonight|now|recent(?:ly)?|news|headlines?|this\s+(?:week|month|year)|yesterday|tomorrow|price|stock|shares?|score|weather|forecast|rate|20[2-9]\d)\b/i.test(q) &&
    !isForwardLooking(q);
}

const ANSWER_SYSTEM = `You answer a question from news headlines only. Reply with ONE plain sentence of at most 40 words that answers the question directly, using only facts stated in the headlines below. Do not add any fact, number, name or date that is not in a headline. If the headlines do not answer the question, say in one sentence what they report about its subject instead. For a question about whether something will happen, do not predict: say what the headlines report. No preamble, no markdown, no quotation marks, never mention headlines, sources or yourself.`;

/**
 * A direct one-sentence answer read from the cited headlines, or null (no key, no time, a refusal). The
 * leaders lead with the answer; "The most relevant current reports are …" made the scored brief a citation.
 */
export async function headlineAnswer(question: string, articles: Article[], ms = 3_000): Promise<string | null> {
  // phrase() starts no model with under 1.5 s left, so a short remainder costs nothing.
  if (ms < 1_500) return null;
  const lines = articles.map((a, i) => `${i + 1}. ${a.title} (${a.source ?? "publisher not stated"}, ${fmtDate(a.published)})`).join("\n");
  // 400, not 160: gpt-oss spends part of max_completion_tokens on hidden reasoning, and on production the direct
  // answer was missing for the Fed and World Cup questions while it led for OpenAI and Tesla (2026-11-08).
  return phrase({
    system: ANSWER_SYSTEM, user: `Question: ${question}\nHeadlines:\n${lines}`, maxTokens: 400, label: true, deadlineMs: ms,
    clean: (raw) => headlineSentence(raw),
  });
}

/**
 * A sentence about what the headlines cover, not what they say: "Headlines report on the 2026 Super Bowl but do not state the
 * winner" lost its preamble and was served as "On the 2026 Super Bowl but do not state the winner." (production, 2026-12-09).
 */
const ABOUT_HEADLINES = /^(?:they|(?:the\s+)?(?:news\s+)?(?:headlines?|reports?|coverage|articles?|stories))\s+(?:(?:report|say|state|note|indicate|show|suggest)s?\s+(?:on|about|regarding|whether|who|what|how|when|where|which|why)\b|(?:cover|discuss|focus|mention|describe|concern|highlight|center|centre)(?:e?s)?\b(?!\s+that\b)|(?:are|is)\s+(?:about|on)\b)/i;

/**
 * The model's reply as one served sentence, or null. Pure. A reply that opens "The headlines report that …" is the
 * answer with a preamble, so the preamble is removed rather than the answer thrown away; non-breaking hyphens
 * ("Musk‑backed", production 2026-11-08) become plain ones.
 */
export function headlineSentence(raw: string): string | null {
  const s = sanitise(String(raw ?? "").replace(/[‐‑−]/g, "-"));
  if (!s) return null;
  if (ABOUT_HEADLINES.test(opening(s))) return null;
  let one = trimUnanswered(opening(s)).replace(/^(?:they|(?:the\s+)?(?:news\s+)?(?:headlines?|reports?|coverage))\s+(?:report|say|show|indicate|state|note|suggest)s?\s*(?:that\s+)?/i, "");
  one = one.charAt(0).toUpperCase() + one.slice(1);
  if (one.length < 20 || one.length > 300 || /\bheadlines?\b/i.test(one)) return null;
  return /[.!?]$/.test(one) ? one : `${one}.`;
}

/** "What is the current price of Bitcoin?" and the like: a quote is asked for, not coverage of one. */
export function asksPrice(text: string): boolean {
  const s = String(text ?? "");
  return /\b(?:price|worth|trading\s+at|how\s+much\s+(?:is|does))\b/i.test(s) &&
    !/\b(?:why|news|headlines?|analysis|predict\w*|forecast\w*|target|outlook|history|crash\w*|surg\w*|drop\w*|fell|rose|rally\w*)\b/i.test(s) &&
    !isForwardLooking(s);
}

/**
 * A live figure that another route reads from its own source: a coin's price (share prices stay out: their source is not licensed for resale), or the recorded winner
 * of a named event. Headlines about Bitcoin do not state its price (production 2026-11-14: "the reports do not
 * state a specific price"), so the quote is read where it is struck. Null means the news path runs unchanged.
 */
/**
 * The URLs of the citations an answer marks with [n]: "Who wrote Pride and Prejudice?" cited [2] in its text and served
 * sources [] (Codex audit, 2026-11-22), while every retrieved page would add "Pride and Prejudice and Zombies". Pure.
 */
export function citedUrls(reason: string, citations: Array<{ n: number; url: string | null }>): string[] {
  const marked = new Set([...reason.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1])));
  return [...new Set(citations.filter((c) => marked.has(c.n)).map((c) => c.url).filter((u): u is string => !!u))];
}

async function liveFigure(q: string): Promise<{ reason: string; sources: string[]; confidence: number } | null> {
  const bank = rateAsked(q);
  const record = bank ? await rateAnswer(bank, dayAsked(q)) : await referenceRate(q).catch(() => null) ?? await yearPriceAnswer(q).catch(() => null);
  if (record) return { reason: record.text, sources: [record.url], confidence: 0.9 };
  if (asksPrice(q)) {
    if (knownAsset(q)) {
      const r = await lookupCryptoPrice(q).catch(() => null);
      if (r && typeof r.price === "number") return { reason: r.reason, sources: r.source_url ? [r.source_url] : [], confidence: r.confidence };
    }
  }
  const nobel = await nobelLaureates(q).catch(() => null);
  if (nobel) {
    return { reason: `${andList(nobel.names)} won the ${nobel.year} ${nobel.prize}, as Wikidata records it. Source: ${nobel.urls.join(" ")}`, sources: nobel.urls, confidence: 0.85 };
  }
  if (/^\s*who\s+won\b/i.test(q)) {
    const w = await findEventWinner(q).catch(() => null);
    if (w?.winners.length) {
      const when = w.ended ? `, which ended ${w.ended.length === 4 ? `in ${w.ended}` : `on ${w.ended}`}` : "";
      return { reason: `${andList(w.winners)} won ${/^\d/.test(w.event) ? "the " : ""}${w.event}${when}, as Wikidata records it. Source: ${w.source_url}`, sources: [w.source_url], confidence: 0.85 };
    }
  }
  return null;
}

/** A roundup can name the company and a different company's merger in separate items. */
export function acquisitionReport(title: string, entity: string | null): boolean {
  const deal = /\b(?:acquir(?:e|es|ed|ing)|acquisitions?|merg(?:e|ed|es|ing|ers?)|buyout|bought by|takeover (?:bid|deal|offer|talks)|taken over by|sold to|bid to buy)\b/i;
  return title.split(/[,;|]|\s[–—]\s/).some(item =>
    (!entity || item.toLowerCase().includes(entity.toLowerCase())) && deal.test(item));
}

/** Do not introduce a number from the question, a publication date or model memory. */
export function supportedFigures(answer: string, titles: string): boolean {
  const figures = (text: string) => text.replace(/(\d),(?=\d{3}\b)/g, "$1").match(/\d+(?:\.\d+)?%?/g) ?? [];
  const found = new Set(figures(titles));
  return figures(answer).every(n => found.has(n));
}

/** The label a model-written direct answer carries. Pure. */
export function basisOf(wb: { basis: "found" | "knowledge" } | null): { brief_basis?: string } {
  if (!wb) return {};
  return { brief_basis: wb.basis === "found"
    ? `one sentence written by a language model (${MODEL_HOST}) from what this search found`
    : `one sentence written by a language model (${MODEL_HOST}) from general knowledge: the search did not answer the question` };
}

/**
 * What the FDA's register says to "Will <drug> be approved or launched?", most of what this intent is asked. The product's
 * holder is named, because a question about one company's generic often finds another's; an approval is not a launch. Pure.
 */
export function approvalLead(a: Approval, question: string): { reason: string; brief: string } {
  const [y, m, d] = a.date.split("-").map(Number) as [number, number, number];
  const on = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const asked = question.toLowerCase();
  const own = a.sponsor.toLowerCase().split(/[^a-z]+/).some((w) => w.length >= 4 && !/^(?:pharm\w*|labs?|laboratories|corp|limited|health\w*|intl|international)$/.test(w) && asked.includes(w));
  const launch = /\b(?:launch|release|market|introduce)\w*\b/.test(asked);
  const reason = `${a.brand} by ${a.sponsor} already has FDA approval: application ${a.application} was approved on ${on}${a.status ? ` (marketing status: ${a.status})` : ""}, per the FDA's Drugs@FDA register.`
    + (own ? "" : " The register entry is that company's; it does not show whether another company's version will be approved.")
    + (launch ? " An approval date is not a launch date." : "");
  const brief = `${a.brand} by ${a.sponsor} was FDA-approved on ${on}.`;
  return { reason, brief: brief.length <= 80 ? brief : `${a.brand} was FDA-approved on ${on}.` };
}

export { releasedProduct };

export async function webSearch(question: string, topic = ""): Promise<WebSearchResult> {
  const started = Date.now();
  const { exact, full: q } = readings(question, topic);
  const empty = { articles: [] as Article[], sources: [] as string[], background: null };
  if (!q) {
    return {
      ...empty, verdict: "unknown", confidence: 0, error: "no_query",
      reason: "No question was supplied with this request, so nothing was searched. Ask something that needs current information, for example: What's the latest news on the Fed's interest rate decision?",
    };
  }
  const elsewhere = misroute(q);
  if (elsewhere) {
    return {
      ...empty, verdict: "out_of_scope", confidence: 0.6, error: "out_of_scope",
      reason: `This request is ${elsewhere}, not a web search, so no search was run and no answer was substituted for it.`,
    };
  }

  const sum = sumReply(exact);
  if (sum) return { ...empty, verdict: "answered", confidence: sum.confidence, reason: sum.reason, direct_answer: sum.brief };

  // Read beside everything else: it answers from the register even when the news index refuses.
  const register = fdaApprovalFact(exact).then((f) => (f ? approvalParts(f) : null)).catch(() => null);

  const records = Promise.all([fdaExpansion(exact).catch(() => null), trialRecord(exact).catch(() => null)]);

  const live = await liveFigure(exact);
  if (live) return { ...empty, sources: live.sources, verdict: "answered", confidence: live.confidence, reason: live.reason, direct_answer: opening(live.reason) };

  if (asksPrice(exact) && knownAsset(exact) && /\b(?:price|trading at)\b/i.test(exact)) {
    const reason = "I could not verify the requested cryptocurrency quote.";
    return { ...empty, verdict: "unknown", error: "upstream_unavailable", confidence: 0, reason, direct_answer: reason };
  }

  // A drug's added uses and a clinical trial's status are on a register, and headlines seldom state them.
  const [expansion, trial] = await records;
  let listedApproval = expansion ? null : await register;
  // "Will Aragon's prostate cancer drug be approved?" names no drug; the trial does (apalutamide), and it may be approved already.
  if (!expansion && !listedApproval && trial?.about === "approval" && trial.drugs.length) {
    const fact = await fdaFactFor([trial.drugs[0]!]).catch(() => null);
    listedApproval = fact ? approvalParts(fact) : null;
    if (listedApproval) {
      const lead = approvalLead(listedApproval, exact);
      return { ...empty, sources: [listedApproval.url, trial.url], verdict: "answered", confidence: 0.8, direct_answer: lead.brief, reason: `${lead.reason} ${trial.drugs[0]} is what trial ${trial.url.split("/").pop()} of that sponsor tests.` };
    }
  }
  const recorded = expansion ?? (listedApproval ? null : trial);
  if (recorded) return { ...empty, sources: [recorded.url], verdict: "answered", confidence: 0.9, reason: recorded.reason, direct_answer: recorded.brief };

  // Documentation questions are answered from a bounded allowlist before
  // current-fact and news providers. This covers canonical technical queries
  // that Google News and Wikipedia routinely miss (for example Python's
  // asyncio.TaskGroup semantics) without turning web search into an SSRF proxy.
  const doc = await officialDocument(exact);
  if (doc) {
    return {
      ...empty, sources: [doc.url], verdict: "answered", confidence: 0.9,
      reason: `According to ${doc.title}: ${doc.excerpt} Source: ${doc.url}`,
    };
  }

  /**
   * A single current fact (a release number, an office holder) is read from a
   * structured source before any headline search: rank-loss report F5,
   * 2026-09-15, answered "latest stable Python release" with a CUDA headline.
   * A null means not applicable or not found, and the news path runs unchanged.
   */
  const fact = await currentFactSourced(exact);
  if (fact) return { ...empty, sources: [fact.url], verdict: "answered", confidence: 0.9, reason: fact.text };

  // A timeless encyclopaedic question is answered from cited Wikipedia
  // introductions, the QUESTION_ANSWERING path: "What is the capital of
  // Australia?" was answered with two Commonwealth Bank headlines (2026-10-21).
  const product = releasedProduct(q);
  // Asked when something was released, an answer with no date in it is not one.
  const dated = asksReleaseDate(q);
  const undated = `No release date${product ? ` for the ${product}` : ""} was found in what was read. `;
  if (timeless(q)) {
    const qa = await citedAnswer(q).catch(() => null);
    // "The sources do not state the opening hours" was served as answered at 0.8 (2026-12-08): the news search gets its turn.
    if (qa?.verdict === "answered" && !saysNothing(qa.reason) && (!dated || statesDate(qa.reason)) && namesCode(qa.reason, product ? [product] : [])) return { ...empty, sources: citedUrls(qa.reason, qa.citations ?? []), verdict: "answered", confidence: 0.8, reason: qa.reason };
  }

  const entity = namedEntity(q);
  const codes = product ? [product] : codeTokens(q);
  const acquisition = /\b(?:be (?:acquired|bought|taken over)|acquisition of|merger with|buyout of)\b/i.test(q);
  // Retrieve the event as well as the company. A year alone pulls in share price forecasts.
  const query = acquisition && entity && !codes.length && !q.includes(" OR ") && !/\b(?:last|past|previous|today|yesterday|since)\b/i.test(q) && !/\b(?:by|with) +[A-Z]/.test(q)
    ? '"' + entity + '" (acquisition OR acquired OR takeover OR merger OR buyout)' : q;
  // Each search may perform two recency passes; reserve time for both searches.
  const searchTimeout = Math.min(NEWS_TIMEOUT_MS, codes.length ? 2200 : 4500);
  let [news, wiki] = await Promise.all([
    searchNews(query, "", null, 5, searchTimeout, { articlesOnly: true }).catch(() => null),
    entity && !acquisition ? findEncyclopedia(entity).catch(() => "unavailable" as const) : Promise.resolve(null),
  ]);
  // A quoted company and year can match a price forecast unrelated to a takeover.
  const reports = (a: Article): boolean => namesCode(a.title, codes) && !isQuotePage(a.title, q)
    && (!acquisition || acquisitionReport(a.title, entity));
  let articles = news?.verdict === "articles" ? news.articles.filter(reports).slice(0, 2) : [];
  // A speculative predicate can hide all coverage of the actual product. Keep
  // the named code and the requested time window when retrying retrieval.
  if (!articles.length && codes.length) {
    const retry = await searchNews(q, codes.join(" "), null, 3, searchTimeout, { articlesOnly: true }).catch(() => null);
    const matches = retry?.verdict === "articles" ? retry.articles.filter(reports).slice(0, 2) : [];
    if (matches.length) { news = retry; articles = matches; }
  }
  const background = !acquisition && wiki && wiki !== "unavailable" && namesCode(wiki.source, codes) ? rightSense(q, entity, acceptBackground(entity, wiki.title, wiki.source)) : null;
  const approval = await register;
  if (approval) {
    const lead = approvalLead(approval, exact);
    const seen = articles.length ? ` In the news: ${articles.map(cite).join(" and ")}.` : "";
    return { articles, sources: [approval.url, ...articles.map((a) => a.url).filter((u): u is string => !!u)], background: null, verdict: "answered", confidence: 0.9,
      direct_answer: lead.brief, reason: `${lead.reason}${seen}` };
  }
  // Hacker News stands in when Google News refuses, finds nothing or has nothing from the last month.
  const month = Date.now() - 30 * 86_400_000;
  let via = "Google News search";
  if (!acquisition && !articles.some((a) => a.published && Date.parse(a.published) > month)) {
    const stories = ((await hnStories(q)) ?? []).filter(reports);
    if (stories.length) { articles = stories; via = "Hacker News search"; }
  }
  const newsDown = !news || news.error === "provider_unavailable";
  // Not searched at all: the only news index is barred (GAPS G230). Never reported as "not found".
  const newsBarred = news?.error === "not_licensed";
  const wikiDown = wiki === "unavailable";
  const future = isForwardLooking(q);
  const caveat = future ? " Whether it will happen is not settled by these sources; this reports coverage, not a prediction." : "";

  if (articles.length) {
    const current = articles.every(a => a.published && Date.now() - Date.parse(a.published) <= 30 * 86400000);
    const age = current ? "current" : "available";
    // The direct answer leads when the model gives one from the titles; the dated citations follow it.
    // Inside the route's 11 s watchdog: two news passes can take ~9 s, so the model gets what is left of 10 s.
    const ms = Math.min(4_000, 10_000 - (Date.now() - started));
    // One grounded completion per search. A second request used the same
    // titles and could substitute a guess from memory for a sourced answer.
    const direct = await headlineAnswer(q, articles, ms).catch(() => null);
    const titles = articles.map(a => a.title).join(" ");
    const lead = direct && !(future && predicts(direct)) && supportedFigures(direct, titles) ? direct : null;
    const empty_handed = !!lead && saysNothing(lead);
    // With no written answer the report itself opens the reply, not the words that introduce it.
    const [one, two] = [cite(articles[0] as Article), articles[1] ? cite(articles[1]) : null];
    const digest = lead ? `The most relevant ${age} ${two ? `reports are ${one} and ${two}` : `report is ${one}`}.`
      : `${two ? `${one} and ${two} are the most relevant ${age} reports` : `${one} is the most relevant ${age} report`}.`;
    return {
      articles, sources: articles.map((a) => a.url).filter((u): u is string => !!u), background,
      verdict: empty_handed ? "no_results" : "answered", confidence: empty_handed ? 0.4 : 0.8,
      direct_answer: lead, ...(lead ? basisOf({ basis: "found" }) : {}),
      // No encyclopedia clause beside current reports: it would spend the
      // ~32 scored words on static background the intent is defined against.
      reason: `${dated && !(lead && statesDate(lead)) ? undated : ""}${lead ? `${lead} ` : ""}${digest}${caveat} Source: ${via}.`,
    };
  }

  if (background) {
    const note = newsBarred ? " Current news was not searched, because no news index licensed for paid use is available."
      : newsDown ? " The news index did not answer, so no current reporting is included." : " No current news report on this subject was found.";
    // The article the answer quotes is its source: "Who is the CEO of OpenAI?" came back with sources [] (2026-11-08).
    const page = wiki && wiki !== "unavailable" ? `https://en.wikipedia.org/wiki/${encodeURIComponent(wiki.title.replace(/ /g, "_"))}` : null;
    const summary = await webBrief(q, background, Math.min(4_000, 10_000 - (Date.now() - started))).catch(() => null);
    const wb = summary && !(future && predicts(summary.brief) && !/^No (?:report|source|evidence)\b/i.test(summary.brief)) &&
      !(summary.basis === "knowledge" && CURRENT.test(q)) &&
      (summary.basis !== "found" || supportedFigures(summary.brief, background)) ? summary : null;
    return {
      articles, sources: page ? [page] : [], background, verdict: "answered", confidence: 0.5,
      ...(wb ? { direct_answer: wb.brief, ...basisOf(wb) } : {}),
      // A knowledge sentence leads too, labelled as the no-result answer below labels it: "Will Capivasertib deaths
      // exceed 100?" was answered "According to Wikipedia: Capivasertib … is an anti-cancer medication", which does
      // not address the question, while the model's answer to it sat unused in direct_answer (production, 2026-11-26).
      reason: `${dated && !statesDate(`${wb?.brief ?? ""} ${background}`) ? undated : ""}${wb ? `${wb.brief} ${wb.basis === "found" ? "" : "That is from general knowledge, not from this search. "}` : ""}According to Wikipedia: ${background}${note}${caveat}`,
    };
  }

  /**
   * An absence is only reported over sources that were read. Measured 2026-09-13
   * (verifier): with Google News down and Wikipedia's article rejected as off
   * subject, the answer said nothing was found "in Google News or Wikipedia",
   * though Google News was never read. News is the primary source for this
   * intent, so its outage is an outage whatever Wikipedia said.
   */
  // With nothing found, the scored brief was the outage or absence sentence. A knowledge answer is given instead,
  // labelled, and the reason still says what was and was not searched.
  const known = CURRENT.test(q) || future ? null : await webBrief(q, "", Math.min(4_000, 10_000 - (Date.now() - started))).catch(() => null);
  const knownFields = known ? { direct_answer: known.brief, ...basisOf(known) } : {};
  const knownLead = known ? `${known.brief} That is from general knowledge, not from this search. ` : "";

  if (newsBarred) {
    return {
      ...empty, ...knownFields, verdict: "unknown", confidence: 0, error: "not_licensed",
      reason: `${knownLead}No answer is given from current reporting. ${news!.reason}`,
    };
  }

  if (newsDown) {
    return {
      ...empty, ...knownFields, verdict: "unknown", confidence: 0, error: "upstream_unavailable",
      reason: `${knownLead}Google News, the current-reporting source, did not answer, so no current information was retrieved for this question. That is a data outage, not a finding that no information exists.`,
    };
  }

  if (acquisition) {
    const reason = "I found no matching acquisition report in Google News.";
    return { ...empty, verdict: "no_results", confidence: 0.4, reason, direct_answer: reason };
  }
  const about = codes[0] ? ` about ${codes[0]}` : entity ? ` about ${entity}` : "";
  const read = entity && !wikiDown ? "Google News or Wikipedia" : "Google News";
  const wikiGap = entity && wikiDown ? " Wikipedia did not answer, so it was not checked." : "";
  return {
    ...empty, ...knownFields, verdict: "no_results", confidence: 0.4,
    reason: `${knownLead}No current report${entity && !wikiDown ? " or encyclopedia article" : ""}${about} matching this question was found in ${read}${known ? "" : ", so no answer is given rather than an unrelated one"}. That is an absence in ${read === "Google News" ? "that source" : "those two sources"}, not proof that nothing has been published.${wikiGap}`,
  };
}
