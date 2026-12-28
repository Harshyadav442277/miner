/**
 * RESEARCH_QUERY — a research question answered from sources, with the sources
 * named.
 *
 * The canonical description: "asks a research question and expects an answer
 * supported by citations to sources", as distinct from RESEARCH_SYNTHESIS, which
 * wants findings combined across many sources.
 *
 * WHAT THE ROUTED QUESTIONS ACTUALLY ARE. Read from the explorer feed on
 * 2026-09-10, eleven of eleven are forward-looking questions about drugs and
 * trials:
 *
 *   "Will Novartis' Ianalumab be approved?"
 *   "Will Lepodisiran reduce coronary plaque?"
 *   "Was BIOSTREAM.HF trial successful?"
 *   "Will Winclove probiotic treat allergic rhinitis?"
 *
 * Nobody knows whether a drug will be approved, which is why the whole field has
 * sat at 0.0147 for fifty-two epochs. So this module does not predict. It
 * answers the answerable half — what the registered trial record and the
 * published literature show right now — and says plainly that the outcome is not
 * yet decided when it is not. That is a cited answer to a research question,
 * which is what the intent asks for, and it is the only honest one available.
 *
 * THREE SOURCES, EACH NAMED IN THE ANSWER.
 *   ClinicalTrials.gov v2  — the registry. Phase, status and completion date are
 *                            facts about a trial, not opinions about it.
 *   Europe PMC             — the literature. Keyless, and not the OpenAlex index
 *                            that G81 has rate-limited since 2026-09-09.
 *   Wikipedia REST         — the general fallback, for the questions that are
 *                            not biomedical at all.
 */
import { isTechnicalQuestion, technicalResearch } from "./technical-research";
import { pubmed } from "./synthesis-sources";
import { approvalParts, fdaFactFor } from "./fda";
import { ownerAsk, sponsorOnly, sponsorReason } from "./research-sponsor";
import { clauseBrief } from "./clause";
import { otherTrials, outcomeLead, trialBrief, trialSentence, unfinished, type Trial } from "./trial-record";
import { trialListAnswer, trialListAsked } from "./trial-list";
import { phaseQuery, phaseTrialsAnswer, phaseTrialsAsked } from "./phase-trials";
import { readTrials as registryTrials } from "./trial-search";
export type { Trial } from "./trial-record";
const TIMEOUT_MS = Number(process.env.RESEARCH_TIMEOUT_MS ?? 6_000);
const UA = "livecert-miner/1.0 (+https://miner-wine.vercel.app)";
const EPMC = "https://www.ebi.ac.uk/europepmc/webservices/rest/search";
const WIKI = "https://en.wikipedia.org/api/rest_v1/page/summary";

export type ResearchVerdict = "evidence" | "no_evidence" | "unavailable" | "unknown";

export interface Citation {
  /** What the abstract states it found; used for the answer and left out of the citation list. */
  finding?: string | null;
  title: string;
  authors: string | null;
  year: number | null;
  source: string;
  url?: string | null;
}

export interface ResearchResult {
  subject: string | null;
  trials: Trial[];
  citations: Citation[];
  verdict: ResearchVerdict;
  confidence: number;
  /** The answer in at most 80 characters: the field the intent scores. */
  brief?: string;
  answer?: string;
  reason: string;
  error?: string;
}

async function getJson(url: string, timeout = TIMEOUT_MS): Promise<unknown> {
  const r = await fetch(url, {
    redirect: "follow",
    headers: { accept: "application/json", "user-agent": UA },
    signal: AbortSignal.timeout(timeout),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/**
 * The research question inside the request.
 *
 * One of the eleven routed questions arrives as "Extract the dates, quantities,
 * named entities and events from: <a real research question>". The prefix is a
 * misroute from CONTENT_EXTRACTION, and the text after the colon is a genuine
 * research question, so it is read rather than the whole string being searched.
 */
export function researchSubject(text: string): string | null {
  let s = String(text ?? "").trim();
  const after = s.match(/^\s*extracts?\b[^:]{0,120}:\s*([\s\S]+)$/i);
  if (after?.[1]) s = after[1].trim();
  s = s
    .replace(/^\s*(?:please\s+)?(?:tell me|answer|research|find out|look up)\b[\s,:-]*/i, "")
    .replace(/\bcite (?:your )?sources?\b\.?/i, "")
    .replace(/^\s*(?:will|was|is|are|does|do|did|can|could|should|has|have)\b\s+/i, "")
    .replace(/\s+/g, " ")
    .replace(/[?.!]+\s*$/, "")
    .trim();
  return s.length >= 3 ? s.slice(0, 200) : null;
}

/**
 * The distinctive name a question turns on — a drug, a trial, a company.
 *
 * The registry is keyed by name, so searching it with a whole sentence returns
 * nothing. A capitalised token that is not a sentence-opening stop word is the
 * signal; a dotted trial code such as "BIOSTREAM.HF" is one too.
 */
const NAME_STOP = new Set([
  "will", "was", "is", "are", "does", "do", "did", "can", "could", "should", "has", "have",
  "the", "a", "an", "and", "or", "of", "in", "on", "for", "to", "study", "trial", "phase",
  "what", "which", "who", "when", "where", "why", "how", "evidence", "research", "inc",
]);

export function namedEntities(text: string): string[] {
  const s = String(text ?? "");
  const out: string[] = [];
  const push = (v: string): void => {
    const t = v.replace(/['’]s$/i, "").trim();
    if (t && !out.includes(t)) out.push(t);
  };
  for (const m of s.match(/\b[A-Z][A-Z0-9]{2,}[.\-][A-Z0-9]{2,}\b/g) ?? []) push(m);
  // A code written as two words: "Debio 4126" was searched as "Debio", and briefed with a paper on Debio 1452 (2026-12-26).
  for (const m of s.match(/\b[A-Z][A-Za-z]{1,}\s\d{3,}[A-Z]?\b/g) ?? []) if (!/^(?:In|Since|By|Phase|Item|RFC|Year|January|February|March|April|May|June|July|August|September|October|November|December)\s/.test(m)) push(m);
  /**
   * A word is only a proper noun if its capital is not just the start of a
   * sentence. Without this, "Cite your sources." — the tail of the intent's own
   * canonical example — makes "Cite" the subject and the answer becomes
   * Wikipedia's article on citation.
   */
  for (const m of s.matchAll(/(^|[.!?]\s+|\s|^)([A-Z][A-Za-z0-9-]{2,}(?:\s+[A-Z][A-Za-z0-9-]{2,})*)/g)) {
    const run = m[2] ?? "";
    const raw = run.split(/\s+/);
    const words = raw.filter((w) => !NAME_STOP.has(w.toLowerCase()));
    if (words.length === 0) continue;
    /**
     * A capital only signals a name when it is not merely the start of a
     * sentence — but if the sentence STARTED with a stop word that was just
     * dropped, what remains is mid-sentence and is a name after all. Without
     * that second half, "Will Patisiran be approved?" loses Patisiran.
     */
    const opens = (m[1] === "" || /[.!?]\s+$/.test(m[1] ?? "")) && !NAME_STOP.has((raw[0] ?? "").toLowerCase());
    if (opens && words.length === 1) continue;
    if (words.length > 1) push(words.join(" "));
    for (const w of words.slice(opens ? 1 : 0)) if (w.length >= 4) push(w);
  }
  return out;
}

/**
 * Question scaffolding, speculation and filler. None of it appears in the title
 * of a paper about the subject, so leaving it in the search term is what turned
 * the intent's own worked example into a miss.
 */
const TOPIC_STOP = new Set([
  "what", "does", "do", "did", "the", "an", "and", "are", "was", "were", "will", "would",
  "can", "could", "should", "has", "have", "evidence", "say", "says", "about", "for",
  "how", "why", "when", "which", "who", "study", "studies", "find", "finds", "complete",
  "show", "shows", "succeed", "treat", "treats", "reduce", "reduces", "approved", "approval",
  "positive", "successful", "success", "more", "plus", "trial", "trials", "phase", "cite",
  "sources", "source", "your", "there", "any", "with", "from", "that", "this", "into", "research",
  // How a trial was run is no word of its record: "tested" kept a completed Phase 3 trial out of the search (2026-12-28).
  "been", "tested", "testing", "evaluated", "evaluating", "investigated", "investigating", "examined", "examining", "studied", "studying", "assessed", "assessing", "conducted",
]);

/** The searchable topic inside a research question. */
export function topicOf(subject: string): string {
  const words = String(subject ?? "")
    .split(/[^A-Za-z0-9-]+/)
    .filter((w) => w.length >= 3 && !TOPIC_STOP.has(w.toLowerCase()));
  return words.join(" ").trim();
}

/**
 * Words that say what is predicted or wanted, not what the evidence must be about: "approved", "market share",
 * "improved outcomes". The rest of the topic, outside the names, is the qualifier.
 */
const FORECAST = new Set([
  "improved", "improve", "improves", "improvement", "outcome", "outcomes", "gain", "market", "share", "receive",
  "enter", "recruit", "patients", "face", "increase", "adoption", "launch", "approve", "fda", "ema", "regulatory",
  "become", "results", "benefit", "benefits", "effective", "work", "meet", "endpoint", "primary", "grow", "growth",
  "sales", "data", "report", "announce", "file", "submit", "next", "year", "research", "literature", "science",
  "says", "suggest", "suggests", "current", "latest", "recent", "new", "efficacy", "safety", "pass", "fail", "start",
  "drug", "drugs", "medicine", "treatment", "therapy", "product", "company",
  // Measured on the 99 routed questions (2026-10-26): each of these, kept as a qualifier, lost a right answer.
  "outperform", "develop", "successfully", "succeed", "publish", "profit", "expand", "issue", "beat", "exceed",
  "surpass", "replace", "achieve", "positive", "vaccine", "production", "recruitment", "enrollment", "study",
]);

/**
 * What the question asks about the subject, beyond its name: "bladder cancer" in "Will Nivolumab show improved
 * bladder cancer outcomes?". Asked by name alone, the registry answered with Nivolumab's head-and-neck trial
 * (audit 2026-10-21, G200). A source must be found WITH the qualifier, or nothing is claimed. Pure.
 */
export function qualifierOf(subject: string, names: string[]): string[] {
  const named = new Set(names.flatMap((n) => n.toLowerCase().match(/[a-z0-9-]+/g) ?? []));
  // Three letters count: "eye" was dropped from "diabetic eye disease", leaving "disease" to match a kidney paper.
  const words = topicOf(subject).toLowerCase().match(/[a-z0-9-]{3,}/g) ?? [];
  const qualifier = [...new Set(words.filter((w) => !named.has(w) && !FORECAST.has(w) && !GENERIC_QUALIFIER.has(w) && !/^\d+$/.test(w)))];
  // A long passage is not a question with a qualifier: an 18-word one made the registry refuse the search.
  return qualifier.length <= 4 ? qualifier : [];
}

export const BIOMEDICAL = /\b(?:trials?|drugs?|vaccin\w*|patients?|diseases?|cancers?|tumou?rs?|therap\w*|treat\w*|clinical|efficacy|dos(?:e|age|ing)|syndromes?|health\w*|diets?|dietary|fasting|exercise|sleep|medical|medicines?|medications?|proteins?|genes?|genetic\w*|gene|crispr\w*|cells?|brain|cogniti\w*|alertness|blood|heart|cardi\w*|fibrillation|infection\w*|virus\w*|bacteri\w*|antibiotic\w*|diabet\w*|obes\w*|supplement\w*|nutri\w*|caffeine|creatine|mortality|symptoms?|depress\w*|anxiety|autis\w*|fda|ema|biolog\w*|[a-z]{4,}(?:mab|nib|tide|statin|vir|cept|gene|cel|mycin|zole|pril|sartan))\b/i;

/** Too broad to tell one study from another: "disease" matched diabetic kidney disease for an eye question. */
const GENERIC_QUALIFIER = new Set([
  "disease", "diseases", "disorder", "disorders", "condition", "conditions", "health", "effect", "effects",
  "people", "use", "the", "and", "for", "its", "their", "more", "get", "gets", "got", "make", "take", "give",
  "see", "set", "put", "way", "two", "one", "new",
]);

/**
 * The names to search, without a single word already inside a longer name: "Inari Medical" also offered
 * "Medical", which matched another company's device paper (G200, 2026-10-26). Pure.
 */
export function searchNames(question: string): string[] {
  const all = namedEntities(question).filter((n) => !ORG_WORD.has(n.toLowerCase()));
  // A drug or trial code first ("LY3537021" before "Eli Lilly"): a sponsor's name matched a business-news paper.
  return [...all.filter((n) => /\d/.test(n)), ...all.filter((n) => !/\d/.test(n))].slice(0, 3);
}

/** A company-name word that names no company on its own ("Inari Medical" offered "Medical"). */
const ORG_WORD = new Set([
  "medical", "pharma", "pharmaceutical", "pharmaceuticals", "bio", "biosci", "biosciences", "biotech", "health",
  "healthcare", "systems", "labs", "group", "therapeutics", "sciences", "scientific", "corporation", "corp",
  "company", "cardiovascular", "holdings", "international", "technologies", "global",
]);

/**
 * A forecast about a state's political decision: "Will Pakistan sanction Iran?", "Will Pakistan mediate
 * Houthi-Iran tensions?". A trial registry and a medical index cannot answer it; the first was answered with
 * a root-canal trial in Iran. Pure.
 */
export function asksPoliticalDecision(question: string): boolean {
  const q = String(question ?? "");
  return /^\s*(?:will|would|is\s+\S+\s+going\s+to)\b/i.test(q) &&
    /\b(?:sanction|sanctions|mediate|invade|attack|annex|recogni[sz]e|negotiate|ceasefire|tariffs?|embargo|blockade|retaliate|ally|treaty|elect(?:ion)?|impeach|veto|deport|extradite|war)\b/i.test(q) &&
    !/\b(?:trial|drug|vaccine|therapy|treatment|patients?|disease|cancer|clinical|fda|approval|dose)\b/i.test(q);
}

export function namedEntity(text: string): string | null {
  return namedEntities(text)[0] ?? null;
}

/**
 * Does this source record actually concern the term it was found with?
 *
 * The check exists because of a measured failure, not a hypothetical one. Asked
 * "Will Novartis' Ianalumab be approved?", the registry was queried for the
 * SPONSOR and answered with a terminated docetaxel study, and Europe PMC
 * answered with a paper on Chagas disease. Both were confident, both were
 * citations, and neither was about ianalumab. A source that does not name the
 * subject is not evidence about the subject.
 */
export function mentions(haystack: string, term: string): boolean {
  const words = term.toLowerCase().match(/[a-z0-9-]{4,}/g) ?? [];
  const t = haystack.toLowerCase();
  if (words.length === 0) return t.includes(term.toLowerCase());
  // A single name has to appear. A phrase is a topic, and a title that carries
  // most of its content words is about that topic.
  if (words.length === 1) return t.includes(words[0] as string);
  return words.filter((w) => t.includes(w)).length / words.length >= 0.6;
}

export async function findTrials(term: string, pageSize = 10): Promise<Trial[] | "unavailable"> {
  const found = await readTrials(`query.term=${encodeURIComponent(term)}&pageSize=${pageSize}`);
  return found === "unavailable" ? found : found.trials;
}

const readTrials = (query: string) => registryTrials(query, TIMEOUT_MS);

/**
 * NCBI allows three requests a second without a key, and one PubMed read is two (esearch, efetch). The candidate
 * probes run at once, so each PubMed read waits for its own slot rather than all three landing in one second.
 */
let ncbiNext = 0;
async function ncbiTurn(): Promise<void> {
  const now = Date.now();
  const at = Math.max(now, ncbiNext);
  ncbiNext = at + 700;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

/**
 * Papers on `term` from PubMed, the same filter applied as for Europe PMC. Each word must be in a title or abstract
 * (synthesis-sources.ts), and with `about` the abstract must name the qualifier.
 */
export async function pubmedLiterature(term: string, about: string[] = []): Promise<Citation[] | "unavailable"> {
  const words = String(term ?? "").split(/\s+/).map((w) => w.replace(/["()[\]]/g, "")).filter((w) => w.length >= 2);
  if (!words.length) return [];
  await ncbiTurn();
  const found = await pubmed(words, null);
  if (found === "unavailable") return "unavailable";
  return found.flatMap((s) => (about.length && !namesAll(`${s.title} ${s.abstract}`, about) ? [] : [{
    title: s.title, authors: s.firstAuthor, year: s.year, source: "PubMed", url: /^PMID \d+$/.test(s.id) ? `https://pubmed.ncbi.nlm.nih.gov/${s.id.slice(5)}/` : null, finding: statedFinding(s.abstract),
  }])).slice(0, about.length ? 8 : 3);
}

/**
 * The first answer that found something; else an empty answer if any index answered; else "unavailable".
 */
function firstFound(reads: Array<Promise<Citation[] | "unavailable">>): Promise<Citation[] | "unavailable"> {
  return new Promise((resolve) => {
    let left = reads.length;
    let empty = false;
    for (const p of reads) {
      p.catch(() => "unavailable" as const).then((v) => {
        if (Array.isArray(v) && v.length) resolve(v);
        if (Array.isArray(v)) empty = true;
        if (--left === 0) resolve(empty ? [] : "unavailable");
      });
    }
  });
}

/**
 * What an abstract itself says it found: the first sentence after its conclusion heading, else its last sentence that
 * reports a result. Null when it states neither. Pure.
 */
export function statedFinding(abstract: string): string | null {
  const text = String(abstract ?? "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  const sentences = (s: string): string[] => s.split(/(?<=[.])\s+(?=[A-Z])/).map((x) => x.trim());
  const headed = text.match(/(?:\b(?:CONCLUSIONS?|Conclusions?|INTERPRETATION|Interpretation)\b|\bIn conclusion\b)[\s:.,]*(.+)$/)?.[1];
  const found = headed ? sentences(headed)[0] : sentences(text).reverse().find((x) =>
    /\b(?:we (?:found|show|conclude)|findings?|results?|showed|shows|demonstrat\w+|suggests?|indicat\w+|associated|improv\w+|reduc\w+|increas\w+|no (?:significant )?(?:effect|difference|evidence))\b/i.test(x));
  return found && found.split(/\s+/).length >= 6 && found.length <= 400 ? found.charAt(0).toUpperCase() + found.slice(1) : null;
}

/**
 * Papers on `term`: Europe PMC, and PubMed when Europe PMC fails or has not answered within the hedge.
 *
 * Measured 2026-11-26 from this machine: Europe PMC answered the routed research terms in 6.4 to 15.6 s on half the
 * probes (Riliprubart 14.8 s, ADI-PEG 20 15.6 s) against this route's 6 s timeout, while PubMed's esearch answered
 * the same terms in 0.5 to 1.2 s. With no trial naming the subject, that timeout made the whole answer
 * `unavailable` (6 of 25 archived /research calls, 2026-11-24 to 25).
 */
export async function findLiterature(term: string, about: string[] = []): Promise<Citation[] | "unavailable"> {
  const hedgeMs = Number(process.env.RESEARCH_HEDGE_MS ?? 2_000);
  const epmc = europePmcLiterature(term, about);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const early = await Promise.race([epmc, new Promise<null>((r) => { timer = setTimeout(() => r(null), hedgeMs); })]);
  clearTimeout(timer);
  if (Array.isArray(early)) return early;
  const pm = pubmedLiterature(term, about).catch(() => "unavailable" as const);
  return early === "unavailable" ? pm : firstFound([epmc, pm]);
}

const epmcUrl = (r: { id?: string; source?: string }): string | null => (r.id && r.source ? `https://europepmc.org/article/${r.source}/${r.id}` : null);

/**
 * Papers on `term` in Europe PMC. With `about`, only papers whose title or abstract names one of those words: the
 * question's qualifier, which a paper on the drug alone does not address (G200).
 */
export async function europePmcLiterature(term: string, about: string[] = []): Promise<Citation[] | "unavailable"> {
  try {
    const d = (await getJson(
      `${EPMC}?query=${encodeURIComponent(term)}&format=json&pageSize=${about.length ? 8 : 3}&resultType=core`,
    )) as { resultList?: { result?: Array<{ id?: string; source?: string; title?: string; authorString?: string; pubYear?: string; abstractText?: string }> } };
    return (d.resultList?.result ?? []).flatMap((r) => {
      if (!r.title) return [];
      if (about.length && !namesAll(`${r.title} ${r.abstractText ?? ""}`, about)) return [];
      const year = Number(r.pubYear);
      return [{
        title: r.title.replace(/\.$/, ""),
        authors: r.authorString ? r.authorString.replace(/\.$/, "") : null,
        year: Number.isFinite(year) ? year : null,
        source: "Europe PMC",
        url: epmcUrl(r),
        finding: statedFinding(r.abstractText ?? ""),
      }];
    });
  } catch {
    return "unavailable";
  }
}

/**
 * The clinical words a lay word stands for. Retinopathy trials never say "eye", so "Will Semaglutide treat
 * diabetic eye disease?" was answered with a diabetic foot-ulcer trial (G200, 2026-10-26).
 */
const CLINICAL: Record<string, string[]> = {
  eye: ["retin", "macula", "ocular", "ophtha", "vision", "visual", "glauco", "cornea"],
  eyes: ["retin", "macula", "ocular", "ophtha", "vision", "visual", "glauco", "cornea"],
  heart: ["cardia", "cardio", "corona", "myocar"],
  kidney: ["renal", "nephro"],
  liver: ["hepati", "hepato"],
  lung: ["pulmon", "respir"],
  skin: ["dermat", "cutane"],
  brain: ["neuro", "cerebr"],
  bone: ["osteo", "skelet"],
  pediatric: ["child", "paedia", "infant", "adoles"],
  paediatric: ["child", "pediat", "infant", "adoles"],
  children: ["pediat", "paedia", "child"],
};

/**
 * Whether `text` names the `words` (all of one or two, all but one of more) at the start of a word, each cut to six letters so "cancers"
 * meets "cancer", or through a clinical word it stands for. Any one word was too weak: "diabetic" alone
 * matched a foot-ulcer trial for an eye question. The word start matters for short words: "eye" must not
 * match "Seyed". Pure.
 */
export function namesAll(text: string, words: string[]): boolean {
  const t = String(text ?? "").toLowerCase();
  const starts = (part: string): boolean =>
    new RegExp(`(?:^|[^a-z0-9])${part.slice(0, 6).replace(/[.*+?^${}()|[\]\\-]/g, "\\$&")}`).test(t);
  // A hyphenated word matches when all its parts do: "alpha-thalassemia" meets "Alpha (α)-Thalassemia" and not
  // "Beta-thalassemia" (G200, 2026-10-26).
  const names = (w: string): boolean =>
    w.toLowerCase().split("-").filter((p) => p.length >= 2).every(starts) || (CLINICAL[w.toLowerCase()] ?? []).some(starts);
  // Three or more words: all but one, so "Rosalind Franklin's DNA image misinterpreted" still meets a paper on
  // her DNA photograph.
  const hits = words.filter(names).length;
  return words.length >= 3 ? hits >= words.length - 1 : hits === words.length;
}

export async function findEncyclopedia(term: string): Promise<Citation | null | "unavailable"> {
  try {
    const d = (await getJson(`${WIKI}/${encodeURIComponent(term.replace(/\s+/g, "_"))}`)) as {
      title?: string; extract?: string; type?: string;
    };
    if (!d.extract || d.type === "disambiguation") return null;
    return { title: d.title ?? term, authors: null, year: null, url: `https://en.wikipedia.org/wiki/${encodeURIComponent((d.title ?? term).replace(/ /g, "_"))}`, source: `Wikipedia: ${d.extract.split(/(?<=\.)\s/)[0]}` };
  } catch (e) {
    return /HTTP 404/.test(String(e)) ? null : "unavailable";
  }
}

/**
 * The concepts a research question combines, with its scaffolding removed.
 *
 * The node's own RESEARCH_QUERY cases, read from another miner's failure_reason
 * (2026-09-15), are clinical-evidence questions:
 *   "What are the most recent findings regarding the efficacy of CRISPR-Cas9 gene
 *    editing for treating Huntington's disease…"                      (epoch 334)
 *   "What are the current recommendations for managing type 2 diabetes in
 *    patients with chronic kidney disease…"                            (epoch 332)
 * The second became the single search term "current recommendations managing type
 * diabetes patients chronic kidney disease" — the "2" gone, the scaffolding kept —
 * and answered no_evidence; the first found a generic CRISPR review. Split into
 * ["type 2 diabetes", "chronic kidney disease"], Europe PMC returns a 2026
 * consensus statement on exactly that.
 */
export function researchConcepts(question: string): { concepts: string[]; guidance: boolean; recent: boolean } {
  const q = String(question ?? "").replace(/\bcite (?:your )?sources?\b\.?/gi, "").replace(/[?!]+/g, " ").trim();
  const guidance = /\b(?:recommendations?|guidelines?|consensus|best practices?|standard of care)\b/i.test(q);
  const recent = /\b(?:recent|latest|current|new(?:est)?|up-to-date)\b/i.test(q);
  const core = q
    // "Does intermittent fasting help with weight loss?" searched for the concept "Does intermittent fasting help"
    // and led with a bare paper title (production, 2026-12-25).
    .replace(/^\s*(?:does|do|can|could|will)\s+(.+?)\s+(?:help(?:s)?(?:\s+(?:with|to))?|improve|reduce|cause|prevent|affect|lower|increase|boost|work\s+for)\s+/i, "$1 | ")
    // "What does research say about creatine and cognition?" kept "What does research say about creatine"
    // as a concept (G200).
    .replace(/^\s*what\s+(?:does|do)\s+(?:the\s+)?(?:(?:peer-reviewed|published|clinical|scientific|current|recent|available|best)\s+)*(?:research|evidence|literature|science|data|studies)\s+(?:say|show|suggest|tell\s+us)\s+(?:about\s+)?/i, "")
    .replace(/^\s*(?:what|which)\s+(?:are|is|were|was)\s+(?:the\s+)?/i, "")
    .replace(/^(?:(?:most\s+)?(?:recent|latest|current|new(?:est)?|up-to-date|main|key)\s+)*(?:research\s+|clinical\s+)?(?:findings|evidence|recommendations|guidelines|data|results|studies|research|consensus|understanding|advances|developments)\s+(?:on|regarding|about|for|in|of|concerning)\s+/i, "")
    .replace(/\b(?:the\s+)?(?:efficacy|effectiveness|safety|role|use|impact|effects?|benefits?)\s+of\s+/gi, "")
    .replace(/\b(?:for\s+)?(?:treating|managing|treatment\s+of|management\s+of|patients\s+with|people\s+with|adults\s+with|individuals\s+with)\b/gi, " | ")
    .replace(/\bin\s+(?:human\s+)?(?:clinical\s+)?(?:trials?|studies|humans|patients|adults|children)\b.*$/i, "")
    .replace(/[.;]+\s*$/, "");
  const GENERIC = /^(?:gene editing|treatment|therapy|therapies|patients?|management|humans?|adults|children|clinical trials?|efficacy|outcomes?|disease)$/i;
  const concepts = core.split(/\s*\|\s*|\s*,\s*|\s+(?:for|in|with|among|and|versus|vs\.?|on)\s+/i)
    .map((c) => c.replace(/^(?:the|a|an)\s+/i, "")
      .replace(/(?:\s+(?:gene editing|therapy|treatment|efficacy|effectiveness|safety|outcomes?|research|findings))+$/i, "")
      .replace(/['’]s\b/g, "").trim())
    .filter((c) => c.length >= 3 && !GENERIC.test(c));
  return { concepts: [...new Set(concepts)].slice(0, 3), guidance, recent };
}

/** The title words a paper on each asked-for aspect uses: a paper on the causes of X says "drivers" as often. */
const ASPECT_WORDS: Record<string, string[]> = {
  cause: ["causes", "drivers", "factors", "mechanisms"], driver: ["drivers", "causes", "factors"],
  "risk factor": ["risk factors", "causes"], mechanism: ["mechanisms", "causes"],
  effect: ["effects", "benefits", "outcomes"], benefit: ["benefits", "effects"], risk: ["risks", "adverse effects", "safety"],
  symptom: ["symptoms", "signs", "manifestations"], consequence: ["consequences", "effects", "impact"],
};

/**
 * "What are the main causes of antibiotic resistance?": the subject phrase ("antibiotic resistance") and the
 * aspect asked of it. topicOf kept every word, so the indexes were searched for "main causes antibiotic
 * resistance", every title had to carry most of those words, and the answer was no_evidence with no source
 * (2026-11-08). Null when the question is not of that shape, or the phrase is longer than five words. Pure.
 */
export function aspectOf(subject: string): { phrase: string; aspect: string[] } | null {
  const m = String(subject ?? "").trim().match(/^(?:(?:what|which)\s+(?:are|is|were|was)\s+)?(?:the\s+)?(?:(?:main|key|major|primary|principal|leading|common|most\s+common|biggest|top|known)\s+)?(causes?|drivers?|risk\s+factors?|mechanisms?|effects?|benefits?|risks?|symptoms?|consequences?)\s+(?:of|for|behind)\s+(?:the\s+)?(.{3,80}?)[?.!\s]*$/i);
  if (!m) return null;
  const phrase = m[2]!.trim();
  const aspect = ASPECT_WORDS[m[1]!.toLowerCase().replace(/\s+/g, " ").replace(/s$/, "")];
  return aspect && phrase.split(/\s+/).length <= 5 ? { phrase, aspect } : null;
}

export interface Finding extends Citation { conclusion: string | null }

/** Each content word of a concept, cut to six letters so "supplementation" meets "supplement". Pure. */
export function contentKeys(concept: string): string[] {
  const words = concept.toLowerCase().match(/[a-z0-9-]{4,}/g) ?? [];
  return words.length ? [...new Set(words.map((w) => w.slice(0, 6)))] : [concept.toLowerCase()];
}

/**
 * A review, else any paper, whose title names the phrase and one of the aspect's words ("antibiotic resistance"
 * with causes, drivers, factors or mechanisms). Both queries run at once, so the pair costs one timeout.
 */
export async function findAspectLiterature(phrase: string, aspect: string[], recent: boolean): Promise<Finding[] | "unavailable"> {
  const words = ` AND TITLE:"${phrase}" AND TITLE:(${aspect.map((w) => (w.includes(" ") ? `"${w}"` : w)).join(" OR ")})`;
  const [reviews, any] = await Promise.all([
    // Newest first led with "Antibiotic resistance in Helicobacter pylori" for the causes of antibiotic
    // resistance; most cited first leads with "Molecular mechanisms of antibiotic resistance" (2026-11-08).
    findConceptLiterature([phrase], false, recent, `${words} AND PUB_TYPE:review`, !recent),
    findConceptLiterature([phrase], false, recent, words, !recent),
  ]);
  if (Array.isArray(reviews) && reviews.length) return reviews;
  if (Array.isArray(any) && any.length) return any;
  return reviews === "unavailable" && any === "unavailable" ? "unavailable" : [];
}

/**
 * Literature that covers every concept, with each abstract's concluding sentence. `extra` narrows the query;
 * `cited` orders it by citations, so a general review leads rather than this month's narrow one.
 */
export async function findConceptLiterature(concepts: string[], guidance: boolean, recent: boolean, extra = "", cited = false): Promise<Finding[] | "unavailable"> {
  const term = concepts.map((c) => (c.split(/\s+/).length <= 4 ? `"${c}"` : c)).join(" AND ") + extra +
    (guidance ? " AND (guideline OR recommendations OR consensus)" : "") +
    (recent ? ` AND PUB_YEAR:[${new Date().getUTCFullYear() - 5} TO ${new Date().getUTCFullYear()}]` : "") +
    " NOT SRC:PPR";
  try {
    const d = (await getJson(`${EPMC}?query=${encodeURIComponent(term)}&format=json&pageSize=8&resultType=core${cited ? "&sort=CITED%20desc" : ""}`)) as {
      resultList?: { result?: Array<{ id?: string; source?: string; title?: string; authorString?: string; pubYear?: string; abstractText?: string; pubTypeList?: { pubType?: string[] } }> };
    };
    // Relevance order, then: every concept in the TITLE first, and for a guidance
    // question a guideline, consensus statement or review first. Measured live on
    // the diabetes/CKD case: relevance alone led with a pharmacy research letter.
    const kinds = (r: { pubTypeList?: { pubType?: string[] } }): string => (r.pubTypeList?.pubType ?? []).join(" ");
    const rank = (r: { title?: string; pubTypeList?: { pubType?: string[] } }): number =>
      (concepts.every((c) => strip(r.title ?? "").toLowerCase().includes(key(c))) ? 0 : 2) +
      (/guideline|consensus|systematic review|meta-analysis|review/i.test(kinds(r)) ? 0 : guidance ? 1.5 : 0.5);
    const strip = (s: string): string => s.replace(/<[^>]+>/g, "").replace(/&lt;[^&]*&gt;/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
    const key = (c: string): string => (c.toLowerCase().match(/[a-z0-9-]{4,}/g) ?? [c.toLowerCase()]).sort((a, b) => b.length - a.length)[0]!.slice(0, 6);
    const results = (d.resultList?.result ?? []).map((r, i) => ({ r, i })).sort((x, y) => rank(x.r) - rank(y.r) || x.i - y.i).map((x) => x.r);
    return results.flatMap((r) => {
      if (!r.title) return [];
      const title = strip(r.title).replace(/\.$/, "");
      const abstract = strip(r.abstractText ?? "");
      const hay = `${title} ${abstract}`.toLowerCase();
      // Every content word of every concept, not only its longest: "creatine supplementation" was matched by
      // its longest word alone, so a beetroot-juice supplementation review led (G200, 2026-10-21).
      if (!concepts.every((c) => contentKeys(c).every((k) => hay.includes(k)))) return [];
      const conc = abstract.match(/(?:CONCLUSIONS?|Conclusions?|In conclusion|INTERPRETATION)[:.,]?\s*(.+)$/)?.[1] ?? abstract.split(/(?<=[.])\s+(?=[A-Z])/).slice(-1)[0] ?? "";
      const sentence = conc.split(/(?<=[.])\s+(?=[A-Z])/)[0]?.trim() ?? "";
      const year = Number(r.pubYear);
      return [{
        title, authors: r.authorString ? r.authorString.replace(/\.$/, "") : null,
        year: Number.isFinite(year) ? year : null, source: "Europe PMC", url: epmcUrl(r),
        conclusion: sentence.split(/\s+/).length >= 6 ? sentence : null,
      }];
    }).slice(0, 3);
  } catch {
    return "unavailable";
  }
}

/** "differences between A and B", "A vs B", "compare A with B" — the two subjects, or null. */
export function comparedSubjects(text: string): [string, string] | null {
  const s = String(text ?? "").replace(/\?.*$/s, "").trim();
  const m =
    s.match(/\b(?:differences?|distinction|compar(?:e|ison|ing))\s+(?:between\s+|of\s+)?(.{2,60}?)\s+(?:and|with|to|versus|vs\.?)\s+(.{2,60}?)\s*(?:[.;,]|$)/i) ??
    s.match(/^(?:how\s+(?:does|do|is|are)\s+)?(.{2,60}?)\s+(?:versus|vs\.?|compared\s+(?:to|with))\s+(.{2,60}?)\s*(?:[.;,]|$)/i);
  const clean = (x: string | undefined): string => String(x ?? "").replace(/^(?:the|a|an)\s+/i, "").replace(/\s+(?:differ|compare)\b.*$/i, "").trim();
  const a = clean(m?.[1]), b = clean(m?.[2]);
  return a && b && a.toLowerCase() !== b.toLowerCase() ? [a, b] : null;
}

/** The encyclopedia article a phrase names, resolved through Wikipedia's title search first. */
export async function findEncyclopediaBySearch(term: string): Promise<Citation | null | "unavailable"> {
  try {
    const d = (await getJson(`https://en.wikipedia.org/w/rest.php/v1/search/title?q=${encodeURIComponent(term)}&limit=1`)) as {
      pages?: Array<{ key?: string; title?: string }>;
    };
    const page = d.pages?.[0];
    // The found title must carry the phrase's words, or it is a different subject.
    const words = term.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
    if (!page?.key || !words.every((w) => String(page.title ?? "").toLowerCase().includes(w))) return findEncyclopedia(term);
    return findEncyclopedia(page.key);
  } catch {
    return "unavailable";
  }
}

/** Whether the question asks about something not yet settled. */
function isForwardLooking(text: string): boolean {
  return /^\s*(?:will|would|is\s+\w+\s+going to|are\s+\w+\s+going to)\b/i.test(String(text ?? ""));
}

/** A finding in one sentence of at most 80 characters: a bracket goes before a word does. Pure. */
export function shortFinding(said: string): string {
  const t = said.replace(/\s+/g, " ").trim();
  const bare = t.length <= 80 ? t : t.replace(/\s*\([^()]*\)/g, "").trim();
  return clauseBrief(bare);
}

const firstAuthor = (c: Citation): string => (c.authors ? `${c.authors.split(",")[0]} et al.` : "the authors");

export async function answerResearch(question: string): Promise<ResearchResult> {
  const empty = { subject: null, trials: [], citations: [] };
  const subject = researchSubject(question);
  if (!subject) {
    return {
      ...empty, verdict: "unknown", confidence: 0,
      reason:
        `No research question could be read from this request. State the question, for example ` +
        `"What does the evidence say about intermittent fasting?", and it can be answered from the ` +
        `trial registry and the published literature with the sources named.`,
      error: "no_question",
    };
  }

  /**
   * Every candidate name is tried and only a source that NAMES the candidate is
   * kept. The first candidate is often the sponsor rather than the drug, so
   * taking it on faith is how a question about ianalumab gets answered with a
   * docetaxel trial.
   */
  /**
   * Names come from the ORIGINAL question, where an auxiliary still precedes
   * them, and the topic from the cleaned subject. Reading names off the cleaned
   * subject puts the drug at position zero and the sentence-opening rule then
   * discards it.
   */
  const phased = phaseTrialsAsked(question);
  if (phased) {
    const got = await registryTrials(phaseQuery(phased), TIMEOUT_MS);
    if (got !== "unavailable") return phaseTrialsAnswer(subject, phased, got.total, got.trials);
  }
  // "Find clinical trials for CRISPR" asks the registry for a list; read as a topic it cited one study of blood disorders.
  const list = trialListAsked(question);
  if (list) {
    const got = await registryTrials(`query.term=${encodeURIComponent(list.about)}${list.recruiting ? "&filter.overallStatus=RECRUITING" : ""}&pageSize=20`, TIMEOUT_MS);
    if (got !== "unavailable") return trialListAnswer(subject, list, got.total, got.trials);
  }
  if (isTechnicalQuestion(question)) {
    const sides = comparedSubjects(question);
    if (sides) {
      const pages = await Promise.all(sides.map(s=>findEncyclopediaBySearch(s)));
      if (pages.every((p):p is Citation=>p !== null && p !== "unavailable")) {
        return {subject,trials:[],citations:pages,verdict:"evidence",confidence:0.75,
          reason:pages.map(p=>`${p.title}: ${p.source.replace(/^Wikipedia:\s*/,"")}`).join(" ")+` Sources: Wikipedia, "${pages[0]!.title}" and "${pages[1]!.title}".`};
      }
      return {...empty,subject,verdict:"unavailable",confidence:0,reason:"The technical comparison sources could not be verified; no clinical acronym match was substituted."};
    }
    return technicalResearch(question,subject);
  }
  if (asksPoliticalDecision(question)) {
    return {
      ...empty, subject, verdict: "unknown", confidence: 0, error: "out_of_scope",
      reason:
        `"${subject}" asks whether a government will take a political decision. The trial registry and the ` +
        `medical literature this answer reads cannot say that, so no source is cited and nothing is predicted. ` +
        `A news search fits this question.`,
    };
  }
  // "Sanofi's venglustat trial for Fabry's disease": the owner is asked for in the registry's sponsor field and the rest as
  // the search, so the trial read is that company's own.
  const owner = /\bNCT\d{8}\b/i.test(question) ? null : ownerAsk(question);
  const about = owner ? topicOf(owner.about).split(" ").filter((w) => w && !FORECAST.has(w.toLowerCase())).join(" ") : "";
  const sponsor = owner ? (about ? null : owner.sponsor) : sponsorOnly(question);
  if (sponsor && !searchNames(question).some((n) => /\d/.test(n))) {
    const listed = await readTrials(`query.spons=${encodeURIComponent(sponsor)}&sort=LastUpdatePostDate%3Adesc&pageSize=4`);
    if (listed !== "unavailable" && listed.trials.length) {
      return { subject, trials: listed.trials, citations: [], verdict: "evidence", confidence: 0.85, brief: trialBrief(listed.trials[0]!, true),
        ...sponsorReason(sponsor, listed.total, listed.trials) };
    }
  }
  // "the main causes of antibiotic resistance" is searched as "antibiotic resistance", its aspect apart.
  const aspect = aspectOf(subject);
  const topic = aspect ? aspect.phrase : topicOf(subject);
  const names = searchNames(question);
  const ownedP = owner && about ? readTrials(`query.spons=${encodeURIComponent(owner.sponsor)}&query.term=${encodeURIComponent(about)}&pageSize=20`) : null;
  // An approved drug the question names is read from the FDA register beside the other sources (fda.ts).
  const fdaP = fdaFactFor([...(about ? [about] : []), ...names, subject]).catch(() => null);
  // A registry id names the trial outright: "Will Exelixis trial NCT07750158 succeed?" listed no trial and cited
  // Wikipedia's page on the sponsor (2026-12-03 audit). It is looked up first, and only that study answers for it.
  const nct = question.match(/\bNCT\d{8}\b/i)?.[0].toUpperCase() ?? null;
  const terms = [...(nct ? [nct] : []), ...names, ...(topic ? [topic] : [subject])];
  const qualifier = qualifierOf(aspect ? aspect.phrase : subject, names);
  const onlyThatStudy = (t: Trial[]): Trial[] => t.filter((x) => x.id.toUpperCase() === nct);
  // A candidate is searched together with what the question asks about it (G200).
  const withQualifier = (candidate: string): string => {
    if (candidate === nct) return candidate;
    const extra = qualifier.filter((w) => !candidate.toLowerCase().includes(w));
    return extra.length ? `${candidate} ${extra.join(" ")}` : candidate;
  };
  let term = terms[0] ?? subject;
  let trials: Trial[] = [];
  let lit: Citation[] = [];
  let wiki: Citation | null = null;
  let anyIndexDown = false;

  /**
   * Pass one: every candidate against the real indexes, ALL AT ONCE.
   *
   * Tried one after another this cost a full upstream timeout per candidate —
   * measured at 23 seconds for a name neither index holds, against a route
   * watchdog of 11. The watchdog would have fired and turned a perfectly honest
   * "no evidence" into an outage. Firing them together bounds the whole pass to
   * one timeout, and preference is restored afterwards by walking the results in
   * candidate order rather than in completion order.
   *
   * The encyclopedia stays out of this pass: settling for Wikipedia's page about
   * the SPONSOR before the DRUG has been looked up is how "Will Novartis'
   * Ianalumab be approved?" gets answered with a corporate profile of Novartis.
   */
  const { concepts, guidance, recent } = researchConcepts(question);
  // "Will blueberry consumption improve cognition?" asks what the literature says of two things, not how a trial will end.
  const general = !names.length && !/\b(?:trials?|approv\w*|launch|phase)\b/i.test(question);
  const conceptSearch = isForwardLooking(question) && !general ? Promise.resolve(null)
    : concepts.length >= 2 ? findConceptLiterature(concepts, guidance, recent)
    : aspect ? findAspectLiterature(aspect.phrase, aspect.aspect, recent)
    : Promise.resolve(null);
  const probes = await Promise.all(terms.map(async (candidate) => {
    const [t, l] = await Promise.all([
      findTrials(withQualifier(candidate), 10),
      findLiterature(withQualifier(candidate), qualifier),
    ]);
    // A trial names its disease in its conditions when its title does not: CheckMate 274 says "urothelial".
    // When none names the qualifier outright, the registry's own matches for both terms stand, but only those
    // whose title names the candidate: retinopathy trials never say "eye", and without the title check an
    // unrelated biosimilar trial answered "Will FDA fine Fresenius Kabi?" (G200, 2026-10-26).
    let onTopic = t;
    if (t !== "unavailable" && candidate === nct) onTopic = onlyThatStudy(t);
    else if (t !== "unavailable" && qualifier.length) {
      const explicit = t.filter((x) => namesAll(`${x.title} ${x.conditions.join(" ")}`, qualifier));
      onTopic = explicit.length ? explicit : t.filter((x) => mentions(x.title, candidate));
    }
    // A drug code asked about with words no record carries ("VE303 prevent C. diff recurrence") is looked up by itself.
    if (Array.isArray(onTopic) && !onTopic.length && /\d/.test(candidate) && candidate !== nct && qualifier.length) {
      const alone = await findTrials(candidate, 10);
      if (Array.isArray(alone)) onTopic = alone.filter((x) => mentions(x.title, candidate));
    }
    return { candidate, t: onTopic, l };
  }));

  // Outside medicine one capitalised word is not a subject: "Item" in "8-K Item 1.05" was answered with a paper on item
  // covariates, and "Delhi" with cervical screening (2026-12-26). There a source must name what the question is about.
  const biomedical = nct !== null || BIOMEDICAL.test(question);
  const subjectWords = [...new Set((topicOf(subject).toLowerCase().match(/[a-z0-9-]{3,}/g) ?? []).filter((w) => !FORECAST.has(w)))];
  let trialsDown = false;
  let litDown = false;
  for (const { t, l } of probes) {
    if (t === "unavailable") trialsDown = true;
    if (l === "unavailable") litDown = true;
  }
  if (trialsDown || litDown) anyIndexDown = true;
  for (const { candidate, t, l } of probes) {
    // Found with both terms and naming the qualifier, a trial is kept even when its title uses a code
    // ("ACE-536" for luspatercept); without a qualifier, the title must name the candidate as before.
    const onSubject = (text: string): boolean => biomedical || namesAll(text, subjectWords);
    const relevantTrials = t === "unavailable" ? [] : candidate === nct || qualifier.length ? t.filter((x) => candidate === nct || onSubject(x.title)) : t.filter((x) => mentions(x.title, candidate) && onSubject(x.title));
    const relevantLit = l === "unavailable" ? [] : l.filter((x) => mentions(x.title, candidate) && onSubject(`${x.title} ${x.finding ?? ""}`));
    if (relevantTrials.length || relevantLit.length) {
      term = candidate;
      trials = relevantTrials;
      lit = relevantLit;
      break;
    }
  }

  const owned = await ownedP;
  if (owned && owned !== "unavailable" && owned.trials.length) {
    trials = owned.trials;
    term = about;
  }

  // Pass two: only once no candidate is named by a trial or a paper. Here the
  // encyclopedia is the right source, because the subject is a company or a
  // product rather than a molecule. Concurrent for the same reason as pass one.
  if (trials.length === 0 && lit.length === 0) {
    const pages = await Promise.all(terms.map((candidate) =>
      findEncyclopedia(candidate).then((w) => ({ candidate, w }))));
    for (const { candidate, w } of pages) {
      if (w === "unavailable") { anyIndexDown = true; continue; }
      // A summary of the company or country that never touches what was asked is not evidence about it.
      const about = (text: string): boolean => qualifier.every((q) => text.toLowerCase().includes(q.slice(0, 6)));
      if (w && (qualifier.length === 0 || about(w.source)) && (biomedical || subjectWords.length <= 2 || namesAll(`${w.title} ${w.source}`, subjectWords))) { wiki = w; term = candidate; break; }
    }
  }

  /**
   * A question that combines concepts is answered from literature covering all
   * of them, led by what that literature concludes. The concept search runs only
   * for a question that is not a forecast, so a "will X be approved" question is
   * still answered from its trial record.
   */
  const found = await conceptSearch;
  // Concept literature covers every concept, so for "what does research say about A and B" it leads even over
  // a trial, which may match only A: a creatine-for-claudication trial answered creatine and cognition (G200).
  if (Array.isArray(found) && found.length) {
    const [a] = found;
    const by = (c: Finding): string => `${firstAuthor(c)}${c.year ? `, ${c.year}` : ""}`;
    const said = found.find((x) => x.conclusion);
    const lead = said
      ? `"${said.title}" (${by(said)}) concludes: ${said.conclusion}`
      : `The sources found do not settle this: "${a!.title}" (${by(a!)}) states no conclusion in its abstract.`;
    const other = found.find((x) => x !== (said ?? a));
    return {
      subject, trials: [], citations: found.map(({ conclusion: _c, ...c }) => c), verdict: "evidence", confidence: 0.8,
      brief: said?.conclusion ? shortFinding(said.conclusion) : "The papers found state no conclusion on this.",
      reason: `${lead}${other ? ` See also "${other.title}" (${by(other)}).` : ""} Source: Europe PMC.`,
    };
  }

  /**
   * A comparison outside medicine. "What are the main differences between proof
   * of work and proof of stake? Cite sources." searched the registry and Europe
   * PMC for "main differences between proof work proof stake", found nothing,
   * and answered no_evidence (rank-loss report F7). Each side of the comparison
   * is its own subject, so each is looked up in the encyclopedia and cited.
   */
  if (trials.length === 0 && lit.length === 0) {
    const sides = comparedSubjects(question);
    if (sides) {
      const pages = await Promise.all(sides.map((s) => findEncyclopediaBySearch(s)));
      if (pages.every((p): p is Citation => p !== null && p !== "unavailable")) {
        return {
          subject, trials: [], citations: pages, verdict: "evidence", confidence: 0.75,
          reason: pages.map((p) => `${p.title}: ${p.source.replace(/^Wikipedia:\s*/, "")}`).join(" ") +
            ` Sources: Wikipedia, "${pages[0]!.title}" and "${pages[1]!.title}".`,
        };
      }
    }
  }

  const gotTrials = trials;
  const gotLit = lit;
  const gotWiki = wiki;
  const allDown = anyIndexDown && gotTrials.length === 0 && gotLit.length === 0 && gotWiki === null;

  if (allDown) {
    // Name only what did not answer: "Neither the trial registry nor the literature index answered" was served when
    // the registry had answered and only the literature index timed out.
    const down = trialsDown && litDown ? "Neither the trial registry nor the literature indexes answered"
      : trialsDown ? "The trial registry did not answer"
      : litDown ? "The literature indexes (Europe PMC and PubMed) did not answer"
      : "Wikipedia did not answer";
    return {
      ...empty, subject, verdict: "unavailable", confidence: 0,
      reason:
        `${down}, so no cited evidence on ${subject} could be gathered. That is a source outage rather than an ` +
        `absence of research, and the two are not the same thing.`,
      error: "upstream_unavailable",
    };
  }

  const citations = [...gotLit.map(({ finding: _f, ...x }) => x), ...(gotWiki ? [gotWiki] : [])];

  if (gotTrials.length === 0 && citations.length === 0) {
    return {
      ...empty, subject, verdict: "no_evidence", confidence: 0.6,
      brief: biomedical ? clauseBrief(`No registered trial or indexed paper was found on ${topic || subject}.`) : "No paper, trial or encyclopedia page read here answers this question.",
      reason:
        `No registered trial and no indexed publication on ${withQualifier(term)} was found, so nothing is claimed ` +
        `about ${subject}.${aspect && Array.isArray(found) ? ` Europe PMC was also searched for papers whose titles name ` +
          `${aspect.phrase} with ${aspect.aspect.join(", ")}, and none was found.` : ""} ClinicalTrials.gov and the literature index ` +
        `(Europe PMC, or PubMed when Europe PMC was slow) were searched and answered; an absence in those indexes is not ` +
        `proof that no work exists.${biomedical ? "" : " This route reads medical and scholarly sources: a question about current events fits a news or web search."}`,
    };
  }

  /**
   * The lead sentence carries the answer. Roughly 32 words are scored, so the
   * strongest citable fact goes first and the caveat goes last, never the other
   * way round.
   */
  /**
   * Of the trials that name the subject, lead with the one closest to what was
   * actually asked. "Will Lepodisiran reduce coronary plaque?" was being
   * answered with a liver-function study purely because the registry listed it
   * first, when a coronary-plaque study was in the same result set.
   */
  const forward = isForwardLooking(question);
  const asked = new Set([...(topicOf(subject).toLowerCase().match(/[a-z0-9-]{4,}/g) ?? []).filter((w) => !FORECAST.has(w)), ...qualifier]);
  // A word in the title counts twice a word only in the conditions: BL1332's ocular-pain study before its
  // pharmacokinetics study, which lists the same condition. Then, for a question about what will happen, a trial still
  // running before a finished one, and a later phase before an earlier: "Will Venglustat show efficacy?" led with a trial
  // stopped in 2024 because its title holds the word "efficacy" (2026-12-26).
  const phaseAsked = /\bphase\s+([1-4])\b/i.exec(question)?.[1];
  const overlap = (trial: Trial): number => {
    const title = `${trial.title} ${trial.acronym ?? ""}`.toLowerCase();
    const conditions = trial.conditions.join(" ").toLowerCase();
    return [...asked].reduce((s, w) => s + (title.includes(w) ? 2 : conditions.includes(w) ? 1 : 0), 0)
      + (owner && trial.sponsor?.toLowerCase().includes(owner.sponsor.toLowerCase().split(" ")[0]!) ? 2 : 0)
      + (phaseAsked && trial.phase === `Phase ${phaseAsked}` ? 2 : 0)
      + (forward && unfinished(trial) ? 2 : 0) + Number(trial.phase?.match(/[1-4](?=$)/)?.[0] ?? 0) / 2;
  };
  const ranked = [...gotTrials].sort((a, b) => overlap(b) - overlap(a));

  const parts: string[] = [];
  let brief: string | undefined;
  const t = ranked[0];
  if (t) {
    parts.push(forward ? `${outcomeLead(t)} the ${trialSentence(t)}` : `The ${trialSentence(t)}`);
    brief = trialBrief(t, forward);
    if (owned && owned !== "unavailable" && owned.total > 1) parts.push(`The registry lists ${owned.total} trials by or with ${owner!.sponsor} matching "${about}"; this one is the closest to the question.`);
    const also = otherTrials(ranked.slice(1));
    if (also) parts.push(also);
  }
  // The answer is a source's own finding, not a list of titles; where none states one, that is said.
  const c = gotLit.find((x) => x.finding) ?? gotLit[0];
  if (c) {
    const by = `"${c.title}" by ${firstAuthor(c)}${c.year ? ` (${c.year})` : ""} in ${c.source}`;
    const said = c.finding ? `${by} reports: ${c.finding}` : null;
    // With no trial to lead, the finding is the first sentence.
    if (said) parts.push(said);
    else parts.push(t ? `The published evidence includes ${by}.`
      : `The sources found do not settle this; the closest is ${by}. No finding is stated in an abstract read here.`);
    brief ??= c.finding ? shortFinding(c.finding) : "The sources read do not settle this question.";
  } else if (gotWiki) {
    parts.push(gotWiki.source);
    brief ??= shortFinding(gotWiki.source.replace(/^Wikipedia:\s*/, ""));
  }
  const fda = await fdaP;
  if (fda) {
    parts.splice(t ? 1 : 0, 0, fda.replace(/^FDA Drugs@FDA \(openFDA\): /, "On the FDA register (Drugs@FDA): "));
    // An approved drug's new trial is not "no result yet" and nothing more. A comparison is not settled by an approval.
    const a = approvalParts(fda);
    if (a && forward && !/\b(?:outperform|superior|versus|vs|better than|beat)\b/i.test(question)) {
      const both = `${a.brand}: FDA-approved ${a.date}${t ? `; ${t.id} ${t.results_posted ? "has results posted" : `is ${t.status}`}` : ""}.`;
      brief = both.length <= 80 ? both : `${a.brand}: FDA-approved ${a.date}.`;
    }
  }
  if (forward) {
    // The caveat has to name what was actually found. Saying "the trial record
    // above" when the answer carries only a paper describes evidence that is
    // not there.
    const held = gotTrials.length ? "trial record" : gotLit.length ? "published work" : "source";
    // The LEAD trial's status, not any trial's. A finished liver-function study
    // does not mean the coronary-plaque question has been settled.
    parts.push(
      t && /completed|terminated/.test(t.status)
        ? `The outcome is reported in those records rather than predicted here.`
        // "No decision has been recorded" claimed a fact nobody checked: belantamab was FDA-approved (2026-12-03 audit).
        : `The outcome is not predicted here; the ${held}${fda ? " and the FDA record" : ""} above ${fda ? "are" : "is"} the evidence read.`,
    );
  }

  return {
    subject, trials: gotTrials, citations,
    verdict: "evidence", confidence: gotTrials.length ? 0.9 : 0.75, ...(brief ? { brief } : {}),
    // The record, then the register or the closest finding: one sentence left out what is already known.
    answer: parts.slice(0, forward && parts.length > 2 ? 2 : 1).join(" "),
    reason: parts.join(" "),
  };
}
