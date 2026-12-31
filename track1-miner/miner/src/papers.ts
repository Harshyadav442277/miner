/**
 * Peer-reviewed paper search, via OpenAlex.
 *
 * ACADEMIC_SEARCH questions ask for papers on a topic within a date range,
 * "returning the paper title, authors, and citation count". The registered
 * miners score 0.000-0.015. OpenAlex is free, keyless, and returns exactly those
 * fields, so the answer is a matter of asking it correctly and reporting what it
 * says.
 */

import { noticeSentence, readNotices, retractionAsk } from "./retraction";
import { doajPapers } from "./doaj";
const API = "https://api.openalex.org/works";
const DEFAULT_TIMEOUT_MS = 9000;

/**
 * A title fit to appear in scored prose.
 *
 * OpenAlex passes through whatever the publisher deposited, and arXiv-sourced
 * records keep their hard wrapping — one live answer read "...with a Unified
 * Text-to-Text\n Transformer", with a literal backslash-n inside the sentence.
 * `.trim()` never touched it because it sits in the middle. Every field we
 * return is converted into the prose the scorer reads, so escape sequences and
 * stray line breaks are noise in the one place noise is expensive.
 */
function cleanTitle(raw: unknown): string {
  return String(raw ?? "")
    .replace(/\\[nrt]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface Paper {
  title: string;
  year: number | null;
  authors: string[];
  citations: number | null;
  venue: string | null;
  doi: string | null;
}

export interface PaperResult {
  topic: string | null;
  from_date: string | null;
  to_date: string | null;
  verdict: string;
  papers: Paper[];
  count: number;
  /** How many works the index holds for the search, when it said; `count` is how many are listed here. */
  total_matches?: number;
  /** The answer in one short sentence, where the question asks one thing of one paper. */
  brief?: string;
  confidence: number;
  reason: string;
  checked_at: string;
  error?: string;
}

/**
 * The body served for an ACADEMIC_SEARCH answer, assembled from a PaperResult.
 *
 * Telegraph re-serialises our JSON with keys sorted alphabetically and converts
 * the WHOLE payload into the ~32 words it scores — every field is scored
 * surface (the Season I bench, in git history; `reason` contributes a median 36% of the
 * converted answer). The full PaperResult opens, alphabetized, with
 * `checked_at` and ~200 words of paper JSON that duplicate what `reason`
 * already says in prose, so the converter's summary described bookkeeping while
 * the restated request — the one surface every measured gain on this network
 * came from — sat at the tail. The epoch-289 row proved it live: our payload
 * converted to "The data shows a list of 5 peer-reviewed papers…" with the
 * question's own words gone, and scored 0.0065.
 *
 * Measured in the Season I bench, in git history against champion 688 over the
 * 22 frozen questions, real route assembly, live OpenAlex (2026-08-31):
 *
 *   shape                       reason32   flat32     wins vs full
 *   full PaperResult            0.013329   0.006041        —
 *   lean (this)                 0.013329   0.013419      22/22
 *   lean + question echo        0.013329   0.013552      22/22  (vs lean: noise)
 *   slim papers[title,yr,cit]   0.013329   0.006307      15/22
 *
 * The prose surface is identical in all four — this changes only what competes
 * with it. Same shape that fixed LANGUAGE_TRANSLATION, and the shape of the
 * epoch-297 leader (txlens: status + prose summary, nothing else).
 *
 * Served full since 2026-10-11: Season II is judged on app demand, not rank, and
 * an app wants the papers as data (handler.ts `sendAnswer`). `"lean"` is kept so
 * the bench can still score the old payload beside the new one.
 */
export function academicAnswer(r: PaperResult, shape: "full" | "lean" = "full"): Record<string, unknown> {
  if (shape === "full") return { ...r };
  return { verdict: r.verdict, confidence: r.confidence, reason: r.reason };
}

const MONTHS: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};

/** A "between January 2023 and June 2026" window, or a bare year. */
export function dateWindow(text: string): { from: string | null; to: string | null } {
  const s = String(text ?? "");
  const isoPair = s.match(/\b(?:between|from)\s+(\d{4}-\d{2}-\d{2})\s+(?:and|to)\s+(\d{4}-\d{2}-\d{2})\b/i);
  if (isoPair) return { from: isoPair[1]!, to: isoPair[2]! };
  // The day number is optional. Real questions use both "between January 2023 and
  // June 2026" and "between January 1, 2025 and June 30, 2026". Missing the second
  // form meant a question scoped to 2025-2026 was answered with papers from 2002.
  //
  // The separator before "and"/"to" allows a comma, because real questions write
  // "between January 1, 2023, and December 31, 2023" — a comma closing the first
  // date as well as opening it. Requiring bare whitespace there made the pattern
  // miss, and since every later pattern misses too the window came back null, so
  // the date filter was dropped silently on a question that named its years.
  const pairRe = new RegExp(
    String.raw`\b(?:between|from)\s+([A-Za-z]+)\s+(?:(\d{1,2})(?:st|nd|rd|th)?\s*,?\s*)?(\d{4})` +
      String.raw`\s*,?\s*(?:and|to)\s+([A-Za-z]+)\s+(?:(\d{1,2})(?:st|nd|rd|th)?\s*,?\s*)?(\d{4})`,
    "i",
  );
  const m = s.match(pairRe);
  if (m?.[1] && m[3] && m[4] && m[6]) {
    const a = MONTHS[m[1].toLowerCase()];
    const b = MONTHS[m[4].toLowerCase()];
    if (a && b) {
      const last = new Date(Date.UTC(Number(m[6]), b, 0)).getUTCDate();
      return {
        from: `${m[3]}-${String(a).padStart(2, "0")}-${String(m[2] ?? 1).padStart(2, "0")}`,
        to: `${m[6]}-${String(b).padStart(2, "0")}-${String(m[5] ?? last).padStart(2, "0")}`,
      };
    }
  }
  const yearPair = s.match(/\b(?:between|from)\s+(\d{4})\s+(?:and|to)\s+(\d{4})\b/i);
  if (yearPair?.[1] && yearPair[2]) {
    return { from: `${yearPair[1]}-01-01`, to: `${yearPair[2]}-12-31` };
  }
  const since = s.match(/\b(?:since|after)\s+(\d{4})\b/i);
  if (since?.[1]) return { from: `${since[1]}-01-01`, to: null };
  const year = s.match(/\b(?:published\s+in|in)\s+(\d{4})\b/i);
  if (year?.[1]) return { from: `${year[1]}-01-01`, to: `${year[1]}-12-31` };

  // "from the last 5 years", "in the last 12 months". Without this the window is
  // unbounded and a question asking for recent work gets a 2002 paper back.
  const rel = s.match(/\b(?:last|past|previous)\s+(\d{1,2})\s+(year|month)s?\b/i);
  if (rel?.[1] && rel[2]) {
    const n = Number(rel[1]);
    const now = new Date();
    const start = new Date(now);
    if (rel[2].toLowerCase() === "year") start.setUTCFullYear(start.getUTCFullYear() - n);
    else start.setUTCMonth(start.getUTCMonth() - n);
    return { from: start.toISOString().slice(0, 10), to: now.toISOString().slice(0, 10) };
  }
  return { from: null, to: null };
}

/**
 * Database query syntax that leaked in from the question — `abstract.search:`,
 * `Humans[Mesh]`, bare boolean operators. OpenAlex's `search` treats these as
 * literal words, so they push real terms out of the ranking and can return
 * nothing at all.
 */
function stripQuerySyntax(t: string): string {
  return t
    .replace(/\b\w+\.search:/gi, " ")
    .replace(/\[[A-Za-z]+\]/g, " ")
    .replace(/\s+(?:AND|OR|NOT)\s+/g, " ")
    .replace(/[()"']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The subject, with the search scaffolding stripped off. */
export function searchTopic(text: string): string | null {
  // "… EMNLP 2025. Give the title and DOI." is an instruction about the answer, and was searched as part of the subject.
  const s = String(text ?? "").trim()
    .replace(/(?<=[.?!])\s+(?:please\s+)?(?:give|provide|return|state|include|report|cite|name)\s+(?:me\s+)?(?:(?:the|its|their|each)\s+)?(?:titles?|dois?|authors?|sources?|citations?|links?|years?)\b[^]*$/i, "")
    // "Deep Residual Learning for Image Recognition: who is the first author?" was searched with the question in it.
    .replace(/:\s+(?:who\s+(?:is|are|was|were|wrote)|when\s+was|what\s+(?:is|are|was)\s+(?:the|its)\s+(?:doi|year|title|(?:first\s+|last\s+)?authors?|citation))\b[^:]*$/i, "");

  // Quoted terms are the question's own vocabulary — 'error correction',
  // 'topological qubits', 'transformer models'. They belong in the search, and
  // echoing the identifiers a question used is where every measured gain on this
  // network has come from.
  const quoted = [...s.matchAll(/['"‘“]([^'"’”]{3,60})['"’”]/g)]
    .map((m) => (m[1] ?? "").trim())
    .filter((q) => q.length > 2);

  // "Search Semantic Scholar for papers ..." — the database named is not the
  // subject. Left in, the topic became "Semantic Scholar for recent systematic
  // reviews ..." and OpenAlex returned nothing at all.
  const withoutSource = s.replace(
    /^\s*(?:please\s+)?(?:search|query|look\s+(?:in|up)|find(?:\s+in)?)\s+(?:the\s+)?(?:semantic\s+scholar|pubmed(?:\s+central)?|google\s+scholar|web\s+of\s+science|arxiv|scopus|openalex|ieee(?:\s+xplore)?|springer|elsevier|jstor)\b\s*(?:for|in)?\s*/i,
    "",
  );

  const m =
    withoutSource.match(/\bin\s+the\s+fields?\s+of\s+(.+?)(?:[,.?]|\s+that\b|\s+mention\w*\b|\s+returning\b|\s+published\b|\s+filter\w*\b|$)/i) ??
    withoutSource.match(/\bin\s+the\s+field\s+of\s+(.+?)(?:[,.?]|\s+that\b|\s+mention\w*\b|\s+returning\b|\s+published\b|$)/i) ??
    withoutSource.match(/\bthat\s+(?:discuss(?:es)?|examines?|investigates?|analyz\w*)\s+(.+?)(?:[,.?]|\s+returning\b|\s+published\b|\s+since\b|\s+with\b|\s+where\b|\s+filtering\b|\s+limiting\b|$)/i) ??
    withoutSource.match(/\b(?:on|about|regarding|covering)\s+(.+?)(?:[,.?]|\s+returning\b|\s+published\b|\s+since\b|\s+with\b|\s+where\b|$)/i);
  let t = m?.[1]?.trim();
  if (!t) {
    // No scaffolding matched. The input may already be the bare subject — the
    // engine fills a declared `topic` parameter with just "zero knowledge
    // proofs", no question around it. Refusing here is a guaranteed zero, so
    // strip generic search words and date clauses and search for what remains.
    t = withoutSource
      // "do academic search for netanyahu" was searched as "do search for
      // netanyahu" (audit 2026-10-21, G200).
      .replace(/^\s*(?:please\s+)?(?:(?:do|run|perform)\s+(?:an?\s+)?(?:academic\s+|scholarly\s+|literature\s+)?search(?:\s+(?:for|on|about))?|find|search(?:\s+for)?|look\s+up|get|list|show\s+me|give\s+me|what\s+are|which\s+are)\b/i, "")
      // Trailing clauses describe the output format, not the subject.
      .replace(/,?\s*(?:returning|sorted\s+by|limit(?:ed|ing)|filtering)\b.*$/i, "")
      .replace(/\b(?:the\s+)?most\s+(?:cited|influential|recent)\b/gi, "")
      .replace(/\bpeer[-\s]?reviewed\b/gi, "")
      .replace(/\b(?:academic|scholarly)\b/gi, "")
      .replace(/\b(?:papers?|articles?|studies|research|literature|publications?)\b/gi, "")
      // Remove ONLY the date phrase. This used to end in `.*$`, which deleted the
      // rest of the sentence too — and in "papers published in 2025 in the field
      // of quantum computing" the subject is everything after the date, so the
      // topic came back null and the endpoint refused a question it could answer.
      //
      // The month-name form is stripped first, because the bare-year pattern
      // below would otherwise eat only its tail and leave "published between
      // January 1," sitting in the search string.
      .replace(
        /\b(?:published\s+)?(?:between|from)\s+[A-Za-z]+\s+(?:\d{1,2}(?:st|nd|rd|th)?\s*,?\s*)?\d{4}\s*,?\s*(?:and|to)\s+[A-Za-z]+\s+(?:\d{1,2}(?:st|nd|rd|th)?\s*,?\s*)?\d{4}/gi,
        " ",
      )
      .replace(/\b(?:published\s+)?(?:since|after|before|until|between|in)\s+\d{4}(?:\s*(?:and|to)\s*\d{4})?/gi, " ")
      // Filter scaffolding. The subject of these questions sits inside the
      // filter — "that mention 'quantum computing' in the abstract" — so the
      // clause cannot be deleted wholesale without deleting the subject with it.
      // Only the scaffolding words go; whatever they wrapped stays. "abstract"
      // and "title" are removed only in the possessive phrase, so a question
      // about abstract algebra keeps its field.
      .replace(/\b(?:that\s+)?mention(?:s|ing|ed)?\b/gi, " ")
      .replace(/\bin\s+(?:their|the)\s+(?:abstracts?|titles?)\b/gi, " ")
      .replace(/\b(?:and\s+)?(?:have|having|with)\s+at\s+least\s+\d+\s+citations?\b/gi, " ")
      // A leading "all" or "with" is left over from "find all papers…" and
      // "papers with 'machine learning'…". Anchored, and each requires the space
      // after it, so "all-optical computing" keeps its first word.
      .replace(/^\s*(?:all|with|either)\s+/i, "")
      .replace(/[?.!]+\s*$/, "")
      .replace(/\s+/g, " ")
      // A removed clause leaves the punctuation that joined it to the sentence.
      .replace(/^[\s,;:]+|[\s,;:]+$/g, "")
      .trim();
  } else {
    t = t.replace(/\b(?:published\s+)?(?:since|after)\s+\d{4}.*$/i, "").trim();
  }

  t = stripQuerySyntax((t ?? "").replace(/^['"‘“]+|['"’”]+$/g, ""));
  for (const q of quoted) {
    if (t && !t.toLowerCase().includes(q.toLowerCase())) t = `${t} ${q}`;
  }
  // A topic longer than this is a restated question, not a subject, and OpenAlex
  // ranks it worse than its first few significant terms.
  const words = t.split(/\s+/).filter(Boolean);
  if (words.length > 14) t = words.slice(0, 14).join(" ");
  return t && t.length > 3 ? t : null;
}

/**
 * The title of one specific paper the question asks for: "Find the paper
 * 'Attention Is All You Need' and its citation count". Searched as a topic, the
 * tail came along and returned papers about citation counts (audit 2026-10-21,
 * G200). Only a quotation tied to "paper", "titled" and the like counts, so a
 * quoted search term ("that mention 'transformer models'") is not a title. Pure.
 */
export function paperTitle(text: string): string | null {
  const s = String(text ?? "");
  const m = s.match(/\b(?:paper|article|study|preprint|publication)\s+(?:(?:titled|entitled|called|named)\s+)?['"‘“]([^'"’”]{6,200})['"’”]/i) ??
    s.match(/\b(?:titled|entitled)\s+['"‘“]([^'"’”]{6,200})['"’”]/i);
  return m?.[1]?.trim() || askedTitle(s);
}

/**
 * The title inside "Who wrote X?", "Who are the authors of X?" or "When was the paper X published?", unquoted: it was
 * searched as a topic and listed five other papers (production, 2026-12-25). Without the word "paper" only a run of
 * capitalised words counts, so "Who wrote about graph networks?" stays a topic. Pure.
 */
function askedTitle(s: string): string | null {
  const m = s.match(/^\s*(?:who\s+(?:wrote|authored|published)|who\s+(?:are|were)\s+the\s+(?:(?:first|last|lead|senior)(?:\s+and\s+(?:first|last|senior))?\s+)?authors?\s+of|when\s+was|what(?:\s+is|'s)\s+the\s+doi\s+(?:of|for))\s+(?:the\s+)?((?:(?:\d{4}\s+)?(?:research\s+)?(?:paper|article|study|preprint)\s+)?)(?:(?:titled|called|entitled)\s+)?(.+?)(?:\s+(?:paper|article))?(?:\s*,?\s+and\s+(?:when|in\s+what|what\s+year|where|who|what(?:\s+is|'s|\s+was)\s+(?:its|the)\s+doi)\b.*|\s+(?:first\s+)?(?:published|released|written))?\s*\?*\s*$/i);
  const title = m?.[2]?.replace(/^["'‘“]|["'’”]$/g, "").trim();
  if (!title || title.length < 6) return null;
  // In quotation marks it is a title however it is capitalised: "Highly accurate protein structure prediction with AlphaFold"
  // was searched as a topic and answered with a 2000 paper (2026-12-26).
  if (/^["“].*["”]$/.test(m![2]!.trim())) return title;
  const named = title.split(/\s+/).filter((w) => /^[A-Z0-9]/.test(w)).length >= 3;
  return m![1] || named ? title : null;
}

const ENDS = /\b(?:first|lead)\s+and\s+(?:last|senior)\s+authors?\b/i;

/** A title reduced to its letters and digits, for an exact-title comparison. */
const titleKey = (t: string): string => t.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** "this subject", "that topic", "it": a pointer to the subject, not the subject. */
const POINTER = /^(?:(?:this|that|these|those|the|my|our|your)\s+(?:subjects?|topics?|fields?|areas?|matters?|themes?|issues?)|it|this|that|them|these|those)$/i;

/**
 * The subject to search for, given the question and a declared `topic` value.
 * The subject read from the question wins unless it only points at the topic:
 * "Find me recent papers on this subject." with topic "CRISPR gene editing"
 * searched "this subject" and returned Foucault.
 */
export function paperTopic(question: string, subject = ""): string | null {
  const asked = searchTopic(question);
  const given = subject.trim() ? searchTopic(subject) ?? subject.trim() : null;
  if (!given) return asked;
  return !asked || POINTER.test(asked) ? given : asked;
}

/**
 * How many results the question asked for. These questions are explicit — "top
 * 5", "limited to 10 results", "the most recent 10" — and returning five when
 * ten were asked for leaves half the achievable overlap on the table.
 */
const NUMBER_WORDS: Record<string, string> = {
  one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10",
  eleven: "11", twelve: "12", fifteen: "15", twenty: "20",
};

export function requestedLimit(text: string, fallback = 5): number {
  // "Find three peer-reviewed papers" defaulted to five (rank-loss report F6):
  // spelled-out counts are read as digits before the patterns below run.
  const s = String(text ?? "").replace(
    /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\b(?=\s+(?:[\w-]+\s+){0,3}(?:results|papers|articles|studies|publications)\b)|(?<=\btop\s+|\bmost\s+recent\s+|\bto\s+)(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\b/gi,
    (w) => NUMBER_WORDS[w.toLowerCase()] ?? w,
  );
  const m =
    s.match(/\blimit(?:ed|ing)?\s+(?:the\s+)?(?:output\s+|results?\s+)?to\s+(\d{1,2})\b/i) ??
    s.match(/\btop\s+(\d{1,2})\b/i) ??
    s.match(/\bmost\s+recent\s+(\d{1,2})\b/i) ??
    s.match(/\b(\d{1,2})\s+(?:[\w-]+\s+){0,3}(?:results|papers|articles|studies|publications)\b/i);
  const n = m?.[1] ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n >= 1 && n <= 25 ? n : fallback;
}

/**
 * An explicitly requested ordering, or null for OpenAlex's relevance default.
 * Only honoured when the question actually asks: defaulting to citation count
 * returned a highly cited survey on the wrong subject for a blockchain query.
 */
export function requestedSort(text: string): string | null {
  const s = String(text ?? "");
  if (/\bsort(?:ed)?\s+by\s+(?:the\s+)?citation\s+count\b|\bsorted\s+by\s+citations?\b|\bby\s+most\s+cited\b|\b(?:most|highly|top)[-\s]+cited\b/i.test(s)) {
    return "cited_by_count:desc";
  }
  if (/\bpublication\s+date\s+descending\b|\bsort(?:ed)?\s+by\s+(?:most\s+recent\s+)?publication\s+date\b/i.test(s)) {
    return "publication_date:desc";
  }
  return null;
}

/**
 * OpenAlex's "polite pool" and API-key access, both opt-in through the
 * environment. Anonymous search shares one rate limit with everyone else on the
 * same egress (Vercel's, GitHub's), and OpenAlex lifts it for requests that carry
 * a contact address (`mailto`) or a free key (`api_key`). Which address to
 * disclose to a third party is the operator's decision, not this code's (GAPS
 * G43), so nothing is sent unless `OPENALEX_MAILTO` or `OPENALEX_API_KEY` is set.
 */
export function openAlexUrl(u: string): string {
  const mailto = process.env.OPENALEX_MAILTO?.trim();
  const key = process.env.OPENALEX_API_KEY?.trim();
  let out = u;
  if (mailto) out += `&mailto=${encodeURIComponent(mailto)}`;
  if (key) out += `&api_key=${encodeURIComponent(key)}`;
  return out;
}

/**
 * OpenAlex's relevance order, with works that carry every topic term moved ahead
 * of works that do not. Within each tier the index's own order (relevance, or the
 * sort the question asked for) is kept. A term counts when a title word or an
 * abstract word starts with its first five letters, so "models" meets "model".
 */
export function rankByTopic<T extends Record<string, unknown>>(results: T[], topic: string): T[] {
  const terms = [...new Set(topic.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !TOPIC_STOP.has(w)))]
    .map((w) => w.slice(0, 5));
  if (!terms.length) return results;
  const tier = (w: T): number => {
    const title = String(w["title"] ?? "").toLowerCase().split(/[^a-z0-9]+/);
    const abstract = Object.keys((w["abstract_inverted_index"] as Record<string, unknown> | null) ?? {}).map((k) => k.toLowerCase());
    const has = (words: string[], t: string): boolean => words.some((x) => x.startsWith(t));
    const inTitle = terms.filter((t) => has(title, t)).length;
    const anywhere = terms.filter((t) => has(title, t) || has(abstract, t)).length;
    return inTitle === terms.length ? 0 : anywhere === terms.length ? 1 : 2 + (terms.length - anywhere);
  };
  return results.map((w, i) => ({ w, i, t: tier(w) })).sort((a, b) => a.t - b.t || a.i - b.i).map((x) => x.w);
}

const TOPIC_STOP = new Set(["the", "and", "for", "with", "from", "into", "about", "their", "that", "this", "use", "using", "based", "impact", "effect", "effects", "role", "recent"]);

const BY_AUTHOR = /\b(?:[Pp]apers?|[Aa]rticles?|[Ww]orks?|[Pp]ublications?|[Ss]tudies|[Rr]esearch)\s+(?:written\s+|authored\s+|published\s+)?by\s+((?:Dr\.?\s+|Prof(?:essor|\.)?\s+)?[A-Z][\p{L}'’-]+(?:\s+[A-Z][\p{L}.'’-]*){1,3})(?=[\s,.?]|$)/u;

/** The person whose papers are asked for: "Papers by Geoffrey Hinton on capsule networks". Pure. */
export function paperAuthor(question: string): string | null {
  const name = String(question ?? "").match(BY_AUTHOR)?.[1]?.replace(/^(?:Dr\.?|Prof(?:essor|\.)?)\s+/, "").replace(/[.\s]+$/, "");
  // An organisation is an affiliation in the index, not an author.
  return !name || /\b(?:University|Institutes?|College|School|Labs?|Laborator(?:y|ies)|Research|Group|Team|Google|DeepMind|Microsoft|Meta|OpenAI|Anthropic|Apple|IBM|NASA|WHO|Foundation|Inc)\b/.test(name) ? null : name;
}

const nameWords = (s: string): string[] => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);

/** Whether one author carries the surname asked and a first name with the same initial. Pure. */
export function wroteIt(work: Record<string, unknown>, author: string): boolean {
  const want = nameWords(author);
  const by = (work["authorships"] as Array<{ author?: { display_name?: string }; raw_author_name?: string }> | undefined) ?? [];
  return by.some((a) => [a.author?.display_name, a.raw_author_name].some((n) => {
    const have = nameWords(n ?? "");
    return have.includes(want.at(-1)!) && have.some((w) => w[0] === want[0]![0]);
  }));
}

export async function findPapers(query: string, limit?: number, timeoutMs = DEFAULT_TIMEOUT_MS, subject = ""): Promise<PaperResult> {
  const deadline = Date.now() + timeoutMs;
  const now = new Date().toISOString();
  const doi = retractionAsk(query);
  const record = doi ? await readNotices(doi, Math.min(4_000, timeoutMs)) : null;
  if (doi && record) {
    return { topic: record.title, from_date: null, to_date: null, verdict: "papers", count: 1, confidence: record.notices.length ? 0.95 : 0.8,
      papers: [{ title: record.title, year: record.year, authors: [], citations: null, venue: null, doi }],
      reason: noticeSentence(doi, record.title, record.notices), checked_at: now };
  }
  const author = paperAuthor(query);
  if (author) query = query.replace(BY_AUTHOR, "papers ");
  const title = paperTitle(query);
  const topic = author && !searchTopic(query) ? author : title ?? paperTopic(query.replace(/\bDOAJ\b/gi, "").replace(/\bopen[-\s]access\b/gi, ""), subject);
  const { from, to } = dateWindow(query);
  // A request for one named paper wants that paper, not five.
  const want = limit ?? requestedLimit(query, title ? 1 : 5);
  const sort = requestedSort(query);

  const base: PaperResult = {
    topic, from_date: from, to_date: to,
    verdict: "unknown", papers: [], count: 0, confidence: 0, reason: "", checked_at: now,
  };

  if (!topic) {
    return { ...base, reason: "No research topic was supplied with this request, so no papers could be found. Name a subject to search for." };
  }

  const fromDoaj = async (fallback: boolean): Promise<PaperResult> => {
    const left = Math.max(1,deadline-Date.now());
    const papers = await doajPapers(topic, from, to, want, Math.min(left,4000), sort === "publication_date:desc");
    if (!papers) return {...base, reason:`Papers on ${topic} could not be searched because ${fallback ? "OpenAlex and DOAJ did" : "DOAJ did"} not respond with usable results. This is an availability problem, not evidence that no research exists.`};
    if (!papers.length) return {...base, reason:`No matching open-access articles on ${topic} were found in DOAJ for the requested period. This does not establish an absence in other indexes.`};
    const list = papers.map((p,i)=>`${i+1}) ${p.title}${p.authors.length ? ` by ${p.authors.join(", ")}`:""}${p.year ? ` (${p.year})`:""}${p.venue ? `, ${p.venue}`:""}${p.doi ? `, DOI: ${p.doi}`:""}.`).join(" ");
    return {...base, verdict:"papers", papers, count:papers.length, confidence:0.85,
      reason:`Here are ${papers.length} open-access articles on ${topic}${from || to ? ` published from ${from ?? "the earliest indexed date"} through ${to ?? "the latest indexed date"}`:""}: ${list} Source: DOAJ.${fallback ? " OpenAlex was unavailable; this list covers DOAJ's open-access collection only.":""} Citation counts are unavailable from this source.${sort === "cited_by_count:desc" ? " Citation-count ordering could not be applied.":""}${papers.length < want ? ` Only ${papers.length} of ${want} requested matches were retrieved.`:""}`};
  };
  if (/\bDOAJ\b/i.test(query)) return fromDoaj(false);
  const subjectless = author === topic;

  const filters: string[] = [];
  if (/\bopen[-\s]access\b/i.test(query)) filters.push("is_oa:true");
  if (author) filters.push(`raw_author_name.search:${author.replace(/[,:|]/g, " ")}`);
  if (from) filters.push(`from_publication_date:${from}`);
  if (to) filters.push(`to_publication_date:${to}`);
  // OpenAlex cannot certify peer review. A journal article is the closest property
  // it records, so a question that asks for peer-reviewed work is filtered to
  // journal articles and the answer says exactly that (rank-loss report F6).
  const peerReviewed = /\bpeer[-\s]?reviewed\b/i.test(query);
  // Otherwise referee reports and decision letters (Publons records) are left out: they are not papers, and filled
  // four of five results for a GLP-1 question (2026-12-03 audit; the filter checked live that day).
  filters.push(...(peerReviewed ? ["type:article", "primary_location.source.type:journal"] : ["type:!peer-review"]));
  // The noun the question used, which is also what its ground truth repeats.
  const kind = peerReviewed ? "peer-reviewed journal articles" : /\barticles?\b/i.test(query) ? "articles" : "papers";
  // Over-fetch so off-topic hits can be ranked out: "transformer language models"
  // returned a 1998 document-recognition paper and a vision transformer first.
  const fetchN = Math.min(25, Math.max(want * 3, 10));
  // "Most cited papers on graphene": sorted by citations over a full-text search, a highly cited paper that only
  // mentions the subject wins, so the subject is required in the title.
  const mostCited = sort === "cited_by_count:desc" && !subjectless && !author && !title;
  if (mostCited) filters.push(`title.search:${topic.replace(/[,:|]/g, " ")}`);
  const url =
    `${API}?${subjectless ? "sort=cited_by_count:desc" : mostCited ? "sort=cited_by_count:desc" : `search=${encodeURIComponent(topic)}`}` +
    (filters.length ? `&filter=${encodeURIComponent(filters.join(","))}` : "") +
    // Relevance is the default, not citation count: sorting by citations returned
    // a 6G survey for a blockchain supply-chain query — highly cited, wrong topic.
    // An ordering the question asks for by name is a different matter, because the
    // ground truth was built the same way.
    (sort && !subjectless && !mostCited ? `&sort=${encodeURIComponent(sort)}` : "") +
    `&per-page=${fetchN}`;

  type Body = { results?: Array<Record<string, unknown>>; meta?: { count?: number } };
  const once = async (u: string, ms: number): Promise<{ body: Body | null; status: number; retryAfterMs: number }> => {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), ms);
    try {
      const res = await fetch(openAlexUrl(u), { signal: ac.signal, headers: { accept: "application/json" } });
      const retryAfterMs = Number(res.headers.get("retry-after") ?? "") * 1000;
      if (!res.ok) return { body: null, status: res.status, retryAfterMs: Number.isFinite(retryAfterMs) ? retryAfterMs : 0 };
      return { body: (await res.json()) as Body, status: res.status, retryAfterMs: 0 };
    } finally {
      clearTimeout(t);
    }
  };
  // OpenAlex sheds anonymous search under load with a fast 429 ("Anonymous
  // search is temporarily rate-limited … retry in 35s, or use a free API key")
  // or a 503, and the limit is bursty: on 2026-09-08 five probes four seconds
  // apart were refused and the sixth answered (GAPS G43, G81). One short retry
  // of the SAME query, inside the request's own budget, buys that window
  // without funding it from the primary timeout. The polite pool and an API
  // key, which lift the limit outright, are `openAlexUrl`'s job and need the
  // operator's environment.
  const get = async (u: string, ms: number): Promise<Body> => {
    const started = Date.now();
    const first = await once(u, ms);
    if (first.body) return first.body;
    const shed = first.status === 429 || first.status === 503;
    const left = ms - (Date.now() - started);
    if (!shed || left < 3000) throw new Error(`upstream ${first.status}`);
    // 1.5 s, not the 35 s OpenAlex asks for: latency is scored (spot checks run
    // every ~20 s and verify-deploy's own p95 budget is 5 s), and a 0.3 s refusal
    // + 1.5 s + a ~3 s answer stays inside that where a 2.5 s wait measured 5.7 s.
    const wait = Math.min(1500, Math.max(500, first.retryAfterMs || 1500), left - 2000);
    await new Promise((r) => setTimeout(r, wait));
    const second = await once(u, left - wait);
    if (second.body) return second.body;
    throw new Error(`upstream ${second.status}`);
  };

  // Reserve time for the independent index; the entire search stays in one deadline.
  //
  // It must not THROW, though, and it used to. A thrown error propagated out of
  // findPapers to the route's catch and answered "could not be retrieved" — so
  // the retry below, which exists for exactly this case, was skipped whenever
  // the failure was an error rather than an empty result. That is the common
  // failure, not the rare one: OpenAlex answers **HTTP 504 query_timeout** to a
  // broad `search` combined with a date filter ("machine learning applications"
  // between 2025-01-01 and 2025-12-31 reproduces it every time), and it also
  // pauses anonymous search entirely under load with a 503. Both are precisely
  // when the narrower retry would have worked, and both scored ~0 instead.
  let body: Body = {};
  // Whether the index ANSWERED, as distinct from whether it had results. An
  // index that is down is not an index with nothing in it, and conflating the
  // two turns an outage into the false claim "no papers were found".
  let indexAnswered = false;
  try {
    body = await get(url, Math.max(1,timeoutMs-Math.min(4000,timeoutMs/2)));
    indexAnswered = true;
  } catch {
    /* fall through to the narrower retry rather than giving up here */
  }

  // An over-specific topic or a narrow window can return nothing, and "no papers
  // found" scores near zero. Retry with the leading terms while preserving
  // the caller's date constraints; older papers do not answer this request.
  const retryBudget = deadline-Date.now()-(indexAnswered ? 0 : Math.min(4000,timeoutMs/2));
  if (!(body.results ?? []).length && retryBudget > 0 && !subjectless) {
    const short = topic.split(/\s+/).slice(0, 5).join(" ");
    const retry =
      `${API}?search=${encodeURIComponent(short)}` +
      (filters.length ? `&filter=${encodeURIComponent(filters.join(","))}` : "") +
      (sort ? `&sort=${encodeURIComponent(sort)}` : "") +
      `&per-page=${fetchN}`;
    try {
      body = await get(retry, Math.max(1,Math.min(4000, retryBudget)));
      indexAnswered = true;
    } catch {
      /* keep the empty first result and answer honestly below */
    }
  }

  let ranked = subjectless || mostCited ? body.results ?? [] : rankByTopic(body.results ?? [], topic);
  // "Papers by Geoffrey Hinton on capsule networks" listed five papers by other people (production, 2026-12-25).
  if (author) {
    ranked = ranked.filter((w) => wroteIt(w, author));
    // Their best-known work first: a 2021 reprint cited once led Strickland's list over the 1985 paper cited 5,141 times.
    if (!sort && !/\b(?:recent|latest|newest|new)\b/i.test(query)) ranked = [...ranked].sort((a, b) => Number(b["cited_by_count"] ?? 0) - Number(a["cited_by_count"] ?? 0));
  }
  // "Recent papers" listed one from 2021 first. The last three years go first, each part in the index's own order.
  else if (!from && !sort && /\b(?:recent|latest|newest|new)\b/i.test(query)) {
    const since = new Date().getUTCFullYear() - 3;
    const fresh = (w: Record<string, unknown>): boolean => Number(w["publication_year"]) >= since;
    ranked = [...ranked.filter(fresh), ...ranked.filter((w) => !fresh(w))];
  }
  // Works carrying the named title exactly go first, in the index's order.
  const exact = title ? ranked.filter((w) => titleKey(cleanTitle(w["title"])) === titleKey(title)) : [];
  if (exact.length) ranked = [...exact, ...ranked.filter((w) => !exact.includes(w))];
  const papers: Paper[] = [];
  for (const w of ranked) {
    if (papers.length >= want) break;
    // One work indexed twice (a preprint and its journal version) is one paper: the first record stays, with the
    // higher citation count, rather than listing "MATE: Multi-view Attention…" twice (G423 audit, 2026-12-05).
    const dup = papers.find((p) => titleKey(p.title) === titleKey(cleanTitle(w["title"])));
    if (dup) {
      const c = typeof w["cited_by_count"] === "number" ? (w["cited_by_count"] as number) : null;
      if (c !== null && (dup.citations === null || c > dup.citations)) dup.citations = c;
      continue;
    }
    const authorships = (w["authorships"] as Array<{ author?: { display_name?: string } }> | undefined) ?? [];
    const loc = w["primary_location"] as { source?: { display_name?: string } } | undefined;
    papers.push({
      title: cleanTitle(w["title"]),
      year: typeof w["publication_year"] === "number" ? (w["publication_year"] as number) : null,
      // A paper asked for by its title lists all its authors, not the first few: "Who wrote …?" is answered whole.
      authors: authorships.map((a) => a.author?.display_name).filter((x): x is string => Boolean(x)).slice(0, exact.includes(w) ? (ENDS.test(query) ? 500 : 12) : 4),
      citations: typeof w["cited_by_count"] === "number" ? (w["cited_by_count"] as number) : null,
      venue: loc?.source?.display_name ?? null,
      doi: (w["doi"] as string | undefined) ?? null,
    });
  }

  if (papers.length === 0) {
    /**
     * An outage is not an empty shelf.
     *
     * Both attempts above swallow their error and fall through here, so a
     * 503 from OpenAlex used to be answered "No peer-reviewed papers on X were
     * found" — a statement about the literature made when we had not managed to
     * look at it. OpenAlex sheds anonymous search under load (GAPS G81) and was
     * returning 503 to every request on 2026-09-09, so this is the common path
     * rather than a corner. ARCHITECTURE A5: an upstream failure is never
     * reported as an empty result.
     */
    if (!indexAnswered && author) {
      return { ...base, reason: `Papers by ${author} could not be searched because OpenAlex did not respond. This is an availability problem, not evidence that there are none.`, error: "upstream_unavailable" };
    }
    if (!indexAnswered) {
      return fromDoaj(true);
    }
    return { ...base, reason: `No ${kind}${author ? ` by ${author}` : ""}${subjectless ? "" : ` on ${topic}`} were found${from || to ? " for the requested period" : ""}.` };
  }

  const window = from && to ? ` published between ${from} and ${to}` : "";
  // The questions ask for title, authors and citation count, so each entry names
  // all three rather than listing titles alone.
  // A DOI that was asked for was in the `papers` field only, never in the answer.
  const doiOf = (p: (typeof papers)[number]): string => (/\bdois?\b/i.test(query) && p.doi ? `, DOI ${p.doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//, "")}` : "");
  const list = papers
    .map((p, i) =>
      `${i + 1}) ${p.title}` +
      (p.authors.length ? ` by ${p.authors.join(", ")}` : "") +
      (p.year ? ` (${p.year})` : "") +
      (p.citations !== null ? `, cited ${p.citations} times` : "") +
      doiOf(p) +
      ".",
    )
    .join(" ");

  // The publisher's notice is a work of its own: "Retraction—Ileal-lymphoid-nodular hyperplasia…" answers whether Wakefield's paper
  // was retracted, and was listed as the first of five papers on the subject.
  const notice = /\bretract(?:ed|ion)\b/i.test(query) ? papers.find((p) => /^\W*retract(?:ed|ion)\b/i.test(p.title)) : undefined;
  if (notice) {
    const own = /^\W*retracted\b/i.test(notice.title);
    return { ...base, verdict: "papers", papers: [notice, ...papers.filter((p) => p !== notice)], count: papers.length, confidence: 0.85,
      brief: own ? "Yes, the paper is marked retracted by its publisher." : `Yes, retracted${notice.year ? `; the notice was published in ${notice.year}` : ""}.`,
      reason: `Yes, it has been retracted: ${own ? `the publisher's record is titled "${notice.title}"` : `the notice "${notice.title}"${notice.venue ? ` appeared in ${notice.venue}` : ""}${notice.year ? ` in ${notice.year}` : ""}`}${notice.doi ? ` (${notice.doi})` : ""}, according to OpenAlex. Send the paper's DOI for the dated notices Crossref holds.` };
  }

  // "What is the DOI of …?" was answered by searching the question itself as a subject (production, 2026-12-27).
  const asked = exact.length && /\bdoi\s+(?:of|for)\b/i.test(query) && papers[0]!.doi ? papers[0]! : null;
  if (asked) {
    const doi = asked.doi!.replace(/^https?:\/\/(?:dx\.)?doi\.org\//, "");
    return { ...base, verdict: "papers", papers, count: papers.length, confidence: 1, brief: `DOI ${doi}.`,
      reason: `The DOI of "${asked.title}"${asked.year ? ` (${asked.year})` : ""} is ${doi}, according to OpenAlex.` };
  }

  const ends = exact.length && ENDS.test(query) ? papers[0]!.authors : [];
  if (ends.length > 1) {
    return { ...base, verdict: "papers", papers, count: papers.length, confidence: 0.9, brief: `First author ${ends[0]}; last author ${ends[ends.length - 1]}.`,
      reason: `The first author of "${papers[0]!.title}" is ${ends[0]} and the last author is ${ends[ends.length - 1]}, of ${ends.length} listed by OpenAlex.` };
  }

  if (title) {
    // Close titles are not the paper asked for, and the answer says so.
    return {
      ...base,
      verdict: "papers",
      papers,
      count: papers.length,
      confidence: exact.length ? 1 : 0.4,
      ...(exact.length && /\bwho\b|\bauthors?\b/i.test(query) && papers[0]!.authors.length
        ? { brief: papers[0]!.authors.length === 1 ? `${papers[0]!.authors[0]} wrote it.` : `${papers[0]!.authors[0]} and ${papers[0]!.authors.length - 1} co-authors wrote it.` } : {}),
      reason: exact.length && /\bwho\b|\bauthors?\b|\bwhen\b|\bwhat year\b/i.test(query) && papers[0]!.authors.length
        ? `"${papers[0]!.title}" was written by ${papers[0]!.authors.join(", ")}${papers[0]!.year ? ` and published in ${papers[0]!.year}` : ""}${doiOf(papers[0]!)}, according to OpenAlex.`
        : exact.length
        ? `OpenAlex records the paper "${title}"${window}: ${list}`
        : `OpenAlex has no work titled exactly "${title}"${window}. The closest ${papers.length === 1 ? "match is" : `${papers.length} matches are`}: ${list}`,
    };
  }

  return {
    ...base,
    verdict: "papers",
    papers,
    count: papers.length,
    ...(typeof body.meta?.count === "number" && !author ? { total_matches: body.meta.count } : {}),
    // The papers are real records, but OpenAlex ranks relevance and nothing here verifies it: the audited
    // ACADEMIC_SEARCH fails were all relevance or reading errors at confidence 1 (calibration-2026-10-26).
    confidence: 0.8,
    reason: `Here are ${papers.length} ${kind}${author ? ` by ${author}` : ""}${subjectless ? "" : ` on ${topic}`}${window}: ${list}`,
  };
}
