/**
 * WEB_SEARCH answers read from a public register or a second index of reports.
 *
 * Of 404 web searches the network sent from 20 to 26 December 2026, a quarter asked whether a clinical trial will succeed, recruit or
 * finish. Headlines rarely name the trial, so "Will AstraZeneca's RSV trial NCT06851806 be completed?" came back "no current
 * report", while ClinicalTrials.gov states its status and expected completion. Four of six routed answers of 23 December were
 * "Google News did not answer" (HTTP 429): Hacker News, whose stories most of the other questions are written from, now stands in.
 */
const HEADERS = { accept: "application/json", "user-agent": "livecert-miner/1.0 (+https://miner-wine.vercel.app)" };
const TRIALS = "https://clinicaltrials.gov/api/v2/studies";
const HN = "https://hn.algolia.com/api/v1/search";
const MS = 3_000;

/** A report as newssearch.ts returns one, declared here so that a reader of this module does not reach Google News. */
interface Story { title: string; source: string | null; published: string | null; url?: string }

export interface RegisterAnswer { reason: string; brief: string; url: string }
/** `drugs`: what the trial tests, for a question about approval. */
export interface TrialRecord extends RegisterAnswer { about: TrialAsk["about"]; drugs: string[] }

interface Study {
  hasResults?: boolean;
  protocolSection?: {
    identificationModule?: { nctId?: string; briefTitle?: string };
    statusModule?: { overallStatus?: string; primaryCompletionDateStruct?: { date?: string; type?: string } };
    sponsorCollaboratorsModule?: { leadSponsor?: { name?: string } };
    designModule?: { phases?: string[] };
    conditionsModule?: { conditions?: string[] };
    armsInterventionsModule?: { interventions?: Array<{ name?: string }> };
  };
}

/** Words of the question that name no trial, sponsor, drug or disease. */
const ASKING = new Set(("will is are was were did does do has have the a an to for in of on at by with and or be been its their this that new trial trials study studies "
  + "registry drug drugs vaccine medicine candidate combo combination therapy treatment clinical succeed success successful succeeds pass fail fails work show shows "
  + "report reports result results data positive negative publish published release released recruit recruits recruiting recruitment patients participants enroll enrol "
  + "enrollment enrolment advance advances move progress proceed complete completed completion finish finished start started meet endpoint endpoints prove effective "
  + "efficacy approved approval approve gain get receive soon phase i ii iii iv 1 2 3 4 inc ltd ab llc plc corp co company group pharmaceutical pharmaceuticals pharma "
  + "prevent treat cure help").split(" "));

export type TrialAsk = { terms: string[]; names: string[]; nct: string | null; about: "recruit" | "enrolled" | "complete" | "outcome" | "approval"; phase: string | null };

/** What a question about a clinical trial asks, or null when it is about none. Pure. */
export function trialAsk(question: string): TrialAsk | null {
  const q = String(question ?? "").slice(0, 300);
  const nct = q.match(/\bNCT\d{8}\b/i)?.[0]?.toUpperCase() ?? null;
  const code = /\b[A-Z]{1,6}-?\d{2,}(?:-\d+)*[A-Z]?\b/.test(q);
  const outcome = /\b(?:succe\w+|fail\w*|positive|pass|advance\w*|results?|prevent|treat|enrol\w*|recruit\w*|complet\w*)\b/i.test(q);
  // A drug not yet approved is decided by its trials: "Will Boehringer Ingelheim get MASH drug approval?"
  const approval = /\bapprov\w*\b/i.test(q) && (code || /\b(?:drug|vaccine)\b/i.test(q));
  const trial = !!nct || approval || /\b(?:clinical|trials?|phase\s*(?:[1-4]|i{1,3}v?)\b)/i.test(q)
    || (outcome && (/\b(?:drug|vaccine|registry)\b/i.test(q) || (code && /\b(?:prevent|treat|succeed|results?|recruit\w*)\b/i.test(q))));
  if (!trial || (!outcome && !approval && !nct && !/\bpublish\w*\b/i.test(q))) return null;
  // A court has trials as well; so has a free subscription.
  if (/\b(?:court|jury|judge|lawsuit|sued?|criminal|murder|verdict|free\s+trial|subscription|antitrust)\b/i.test(q)) return null;
  const words = q.replace(/['’]s\b/gi, "").replace(/\bflu\b/gi, "influenza").replace(/\bphase\s*(?:\d|i{1,3}v?)\b/gi, " ")
    .split(/[^\p{L}\p{N}.-]+/u).map((w) => w.replace(/^[.-]+|[.-]+$/g, "")).filter((w) => w.length > 1 && !ASKING.has(w.toLowerCase()));
  const terms = [...new Set(words)];
  const cased = terms.filter((w) => /\p{Lu}|\d/u.test(w) && !/^NCT\d{8}$/i.test(w));
  // A drug's own name is written in lower case: "Will dostarlimab trial show positive results?"
  const names = cased.length ? cased : terms.filter((w) => w.length >= 8);
  if (!nct && !names.length) return null;
  const enrols = /\b(?:recruit\w*|enrol\w*)\b/i.test(q);
  const about = enrols ? (/\b(?:complet\w*|finish\w*|clos\w*)\b/i.test(q) ? "enrolled" : "recruit") : /\b(?:complet\w*|finish\w*)\b/i.test(q) ? "complete" : approval ? "approval" : "outcome";
  return { terms, names, nct, about, phase: q.match(/\bto\s+phase\s*([1-4])\b/i)?.[1] ?? null };
}

const STATUS: Record<string, string> = {
  RECRUITING: "is recruiting", ACTIVE_NOT_RECRUITING: "is under way and has closed recruitment", COMPLETED: "is completed", NOT_YET_RECRUITING: "has not started recruiting",
  ENROLLING_BY_INVITATION: "is enrolling by invitation", TERMINATED: "was terminated early", WITHDRAWN: "was withdrawn", SUSPENDED: "is suspended", UNKNOWN: "has no recently verified status",
};

/** "2026-12-01" as "1 December 2026", "2026-12" as "December 2026". */
function when(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const month = new Date(Date.UTC(y!, (m ?? 1) - 1, 1)).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
  return m ? `${d ? `${d} ` : ""}${month} ${y}` : String(y);
}

const phaseText = (p: string[]): string => {
  const n = p.map((x) => x.match(/\d/)?.[0]).filter(Boolean);
  return n.length ? `phase ${n.join("/")} ` : "";
};

/** The trial's own record as an answer to what was asked. `total`: how many registered trials matched. Pure. */
export function trialAnswer(s: Study, ask: TrialAsk, total: number): TrialRecord | null {
  const p = s.protocolSection;
  const id = p?.identificationModule?.nctId;
  const title = p?.identificationModule?.briefTitle;
  const status = p?.statusModule?.overallStatus ?? "UNKNOWN";
  if (!id || !title) return null;
  const sponsor = p?.sponsorCollaboratorsModule?.leadSponsor?.name;
  const end = p?.statusModule?.primaryCompletionDateStruct;
  const over = end?.type === "ACTUAL" || (!end?.type && !!end?.date && end.date < new Date().toISOString().slice(0, 10) && status === "COMPLETED");
  const due = !end?.date ? "" : over ? `, with primary completion reached in ${when(end.date.slice(0, 7))}` : `, with primary completion expected in ${when(end.date.slice(0, 7))}`;
  const is = STATUS[status] ?? `has the status ${status.toLowerCase().replace(/_/g, " ")}`;
  const posted = s.hasResults ? "results are posted" : "no results are posted";
  const open = status === "RECRUITING" || status === "ENROLLING_BY_INVITATION" || status === "NOT_YET_RECRUITING";
  const lead = ask.about === "recruit" ? (status === "NOT_YET_RECRUITING" ? "Not yet recruiting" : open ? "Yes, it is recruiting now" : "No longer recruiting")
    : ask.about === "enrolled" ? (open ? "Not complete yet" : status === "ACTIVE_NOT_RECRUITING" || status === "COMPLETED" ? "Yes, enrollment has closed" : "Enrollment has stopped")
    : ask.about === "complete" ? (status === "COMPLETED" ? "Yes, it is completed" : status === "TERMINATED" || status === "WITHDRAWN" ? "No, it ended early" : "Not completed yet")
      : s.hasResults && ask.about === "outcome" ? "Results are posted" : "Not known yet";
  const next = ask.phase ? ` It is registered as ${phaseText(p?.designModule?.phases ?? []).trim() || "a study with no phase"}.` : "";
  const others = total > 1 ? ` It is the closest of ${total} registered trials that match.` : "";
  return {
    reason: `${lead}: ${sponsor ? `${sponsor.replace(/[.,]+$/, "")}'${/s$/i.test(sponsor) ? "" : "s"} ` : "the "}${phaseText(p?.designModule?.phases ?? [])}trial ${id}, "${title}", ${is}${due}, and ${posted}, per ClinicalTrials.gov.${next}`
      + `${ask.about === "approval" ? " Approval is a regulator's decision, which that register does not record." : ask.about === "outcome" && !s.hasResults ? " Its outcome cannot be stated before results are reported." : ""}${others} Source: https://clinicaltrials.gov/study/${id}`,
    brief: `${lead}: ${id} ${is === STATUS.ACTIVE_NOT_RECRUITING ? "has closed recruitment" : is}, ${posted}.`,
    url: `https://clinicaltrials.gov/study/${id}`, about: ask.about,
    drugs: (p?.armsInterventionsModule?.interventions ?? []).map((i) => i.name ?? "").filter(Boolean),
  };
}

/**
 * The registered trial a question is about, ranked by the question's words it carries. Null when none carries a name asked and half
 * of the question's words: a sponsor alone picks one of its hundreds of trials at random. Pure.
 */
export function bestTrial(studies: Study[], ask: TrialAsk): Study | null {
  const text = (xs: Array<string | undefined>): string => ` ${xs.filter(Boolean).join(" ").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const flat = (w: string): string => w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const scored = studies.map((s, at) => {
    const p = s.protocolSection;
    const sponsor = text([p?.sponsorCollaboratorsModule?.leadSponsor?.name]);
    const all = sponsor + text([p?.identificationModule?.briefTitle, ...(p?.conditionsModule?.conditions ?? []), ...(p?.armsInterventionsModule?.interventions ?? []).map((i) => i.name)]);
    const has = (w: string): boolean => all.includes(` ${flat(w)}`);
    const named = ask.names.filter(has).length;
    const open = ask.about === "recruit" && p?.statusModule?.overallStatus === "RECRUITING" ? 0.5 : 0;
    // Among equals, the most advanced trial speaks for a drug, not the latest small one to be updated.
    const phase = Math.max(0, ...(p?.designModule?.phases ?? []).map((x) => Number(x.match(/[1-3]/)?.[0] ?? 0))) / 10;
    const carried = ask.terms.filter(has).length;
    return { s, at, named, carried, score: carried + (ask.names.some((w) => sponsor.includes(` ${flat(w)}`)) ? 2 : 0) + open + phase };
  }).filter((x) => x.named > 0 && x.carried >= Math.max(1, ask.terms.length / 2) && (x.carried > 1 || ask.terms.length === 1));
  return scored.sort((a, b) => b.score - a.score || a.at - b.at)[0]?.s ?? null;
}

async function studies(params: Record<string, string>): Promise<{ total: number; list: Study[] } | null> {
  const fields = "NCTId,BriefTitle,OverallStatus,PrimaryCompletionDate,PrimaryCompletionDateType,Phase,LeadSponsorName,Condition,InterventionName,HasResults";
  try {
    const r = await fetch(`${TRIALS}?${new URLSearchParams({ ...params, pageSize: "20", countTotal: "true", fields })}`, { headers: HEADERS, signal: AbortSignal.timeout(MS) });
    if (!r.ok) return null;
    const j = (await r.json()) as { totalCount?: number; studies?: Study[] };
    return { total: j.totalCount ?? j.studies?.length ?? 0, list: j.studies ?? [] };
  } catch { return null; }
}

/** The register's answer to a question about a clinical trial, or null: not such a question, no trial found, or no reply. */
export async function trialRecord(question: string): Promise<TrialRecord | null> {
  const ask = trialAsk(question);
  if (!ask) return null;
  if (ask.nct) {
    const got = await studies({ "filter.ids": ask.nct });
    const s = got?.list.find((x) => x.protocolSection?.identificationModule?.nctId === ask.nct);
    return s ? trialAnswer(s, ask, 1) : null;
  }
  for (const words of [ask.terms, ask.names]) {
    const got = await studies({ "query.term": words.join(" "), sort: "LastUpdatePostDate:desc" });
    if (!got) return null;
    const s = bestTrial(got.list, ask);
    if (s) return trialAnswer(s, ask, got.total);
    if (ask.names.length === ask.terms.length || (ask.names.length < 2 && !/\d/.test(ask.names[0] ?? ""))) return null;
  }
  return null;
}

/** Words of a question that a story's title need not carry: how it is asked, and what is guessed about it. */
const GUESS = new Set(("will would is are was were did does do has have had can could should may might be been being a an the to of on in at by for from with and or its their it he she they "
  + "what who when where which why how there any new latest news recent current about "
  + "soon again more less further ever still than over under after before next year month week today july june may march april august september october november december january february "
  + "launch launched release released get gets got become becomes gain gains go goes face faces see sees make makes find finds stop stops start starts happen happens rise rises drop drops increase "
  + "exceed exceeds receive receives remain remains continue continues return returns improve improved resolve resolved fully patched patch fixed fix confirm confirms confirmed respond responds").split(" "));

export function storyTerms(question: string): string[] {
  return [...new Set(String(question ?? "").slice(0, 300).replace(/['’]s\b/gi, "").split(/[^\p{L}\p{N}.+#-]+/u).map((w) => w.replace(/^[.-]+|[.-]+$/g, ""))
    .filter((w) => w.length > 1 && !GUESS.has(w.toLowerCase()) && !/^20\d\d$/.test(w)))].slice(0, 6);
}

/** Hacker News stories of the last 60 days whose titles carry the question's subject, as reports; null when the index did not answer. */
export async function hnStories(question: string, now = Date.now()): Promise<Story[] | null> {
  const terms = storyTerms(question);
  if (terms.length < 2) return [];
  const since = Math.floor(now / 1000) - 60 * 86_400;
  try {
    const r = await fetch(`${HN}?${new URLSearchParams({ query: terms.join(" "), optionalWords: terms.slice(1).join(" "), tags: "story", hitsPerPage: "20", numericFilters: `created_at_i>${since}` })}`,
      { headers: HEADERS, signal: AbortSignal.timeout(MS) });
    if (!r.ok) return null;
    const j = (await r.json()) as { hits?: Array<{ title?: string; url?: string; points?: number; created_at?: string }> };
    const flat = (s: string): string => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
    const need = Math.max(2, Math.ceil(terms.length * 0.6));
    return (j.hits ?? []).flatMap((h) => {
      if (!h.title || !h.url || !h.created_at) return [];
      const title = flat(h.title);
      // The subject itself (the first term) and most of the others: "Coinbase" alone is not the Coinbase hack.
      const carried = terms.filter((t) => title.includes(` ${flat(t).trim()}`) || (t.length > 5 && title.includes(` ${flat(t).trim().slice(0, -2)}`)));
      if (carried.length < need || !carried.includes(terms[0]!)) return [];
      let host: string;
      try { host = new URL(h.url).hostname.replace(/^www\./, ""); } catch { return []; }
      return [{ carried: carried.length, points: h.points ?? 0, a: { title: h.title, source: host, published: new Date(h.created_at).toISOString(), url: h.url } }];
    }).sort((x, y) => y.carried - x.carried || y.points - x.points).slice(0, 2).map((x) => x.a);
  } catch { return null; }
}
