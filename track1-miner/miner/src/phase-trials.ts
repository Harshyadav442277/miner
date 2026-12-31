/**
 * "What phase 3 trials have tested tirzepatide for obstructive sleep apnea?": the trials of one phase, from the registry's own
 * phase field. Read as a topic, the word "tested" was searched for too, so the completed Phase 3 trial was missed and the
 * answer was that none exists (production, 2026-12-28). Pure.
 */
import { trialSentence, type Trial } from "./trial-record";
import type { ResearchResult } from "./research";

export interface PhaseAsk { words: string; phases: string[]; status: "completed" | "under way" | null; count?: boolean }

const N = "(?:[1-4]|IV|I{1,3}|one|two|three|four)[ab]?";
const PHASE = String.raw`phase\s+(${N}(?:\s*(?:\/|-|–|,|and|or)\s*(?:phase\s+)?${N})*)`;
const KIND = String.raw`(?:(?:clinical|randomi[sz]ed|controlled|human|pivotal)\s+)*(?:trials|studies)`;
const OPEN = String.raw`^(?:please\s+)?(?:(?:(?:can|could|would)\s+you\s+(?:please\s+)?)?(?:what|which|how\s+many|list|find|show(?:\s+me)?|give\s+me|are\s+there|have\s+there\s+been|were\s+there)\b|(?=phase\s))`;
/** The phase before "trials", or after the subject: "Which trials of X are in phase 3?" */
const BEFORE = new RegExp(String.raw`${OPEN}((?:\s+[a-z-]+){0,5}?)(?:\s+|(?<![\s\S]))${PHASE}\s+${KIND}\b(.*)$`, "i");
const AFTER = new RegExp(String.raw`${OPEN}((?:\s+[a-z-]+){0,3}?)\s+${KIND}\b(.*?)\b(?:are|is|were|reached|have\s+reached)\s+(?:now\s+|currently\s+)?(?:in|at)?\s*${PHASE}\s*[?.]*$`, "i");
/** A filter the registry search is not given here: a year, a result, a place in a sequence. */
const UNREAD = /\b(?:(?:19|20)\d\d|since|before|after|during|fail(?:ed|s)?|succeed\w*|success\w*|positive|negative|latest|largest|biggest|first|most|why|show(?:n|ed|s)?|found|find|compare\w*|versus|vs|not|without|except)\b/i;
const FILLER = new Set(("a an the any all of for in on with and or to by have has had been be is are was were there that which who whose did do does now currently ever people patients participants adults "
  + "individuals treatment treating treat therapy use using used testing test tested tests evaluating evaluate evaluated investigating investigate investigated examining examine examined study studying studied "
  + "assessing assess assessed exploring explored looking at involving involve involved exist registered listed run conducted done completed complete finished recruiting ongoing active under way clinical").split(" "));

const ROMAN: Record<string, string> = { i: "1", ii: "2", iii: "3", iv: "4", one: "1", two: "2", three: "3", four: "4" };
/** A drug by its name's ending: a trial that does not name it is not a trial of it. */
const DRUG = /^[a-z]{4,}(?:mab|nib|tide|statin|vir|cept|cel|mycin|zole|pril|sartan|gliflozin|gliptin)$/i;
const phasesOf = (s: string): string[] => [...new Set((s.match(new RegExp(`\\b${N}\\b`, "gi")) ?? []).map((x) => x.toLowerCase().replace(/[ab]$/, "")).map((x) => ROMAN[x] ?? x))];

export function phaseTrialsAsked(question: string): PhaseAsk | null {
  // "… including their NCT IDs" says what to print, and was searched for as words of the record (2026-12-31).
  const q = question.trim().replace(/[\s,]{0,5}(?:\b(?:including|with|and\s+give|give)\b[^.?]{0,20}\bNCT\s*(?:IDs?|numbers?|identifiers?)\b)[^.?]*(?=[.?]*$)/i, "");
  const before = BEFORE.exec(q);
  const after = before ? null : AFTER.exec(q);
  const [lead, phase, rest] = before ? [before[1]!, before[2]!, before[3]!] : after ? [after[1]!, after[3]!, after[2]!] : ["", "", ""];
  if (!phase || /\bNCT\d{8}\b/i.test(q) || UNREAD.test(rest) || UNREAD.test(lead)) return null;
  const words = rest.replace(/['’]s\b/g, "").split(/[^\p{L}\p{N}-]+/u).filter((w) => w && !FILLER.has(w.toLowerCase()));
  if (!words.length || words.length > 8) return null;
  const all = `${lead} ${rest}`;
  const status = /\b(?:completed?|finished)\b/i.test(all) ? "completed" : /\b(?:recruiting|ongoing|active|under\s+way|currently)\b/i.test(all) ? "under way" : null;
  return { words: words.join(" "), phases: phasesOf(phase), status, ...(/^how\s+many\b/i.test(q) ? { count: true } : {}) };
}

/** The registry search for it. */
export function phaseQuery(ask: PhaseAsk): string {
  const status = ask.status === "completed" ? "COMPLETED" : ask.status === "under way" ? "RECRUITING|ACTIVE_NOT_RECRUITING|ENROLLING_BY_INVITATION" : "";
  return `query.term=${encodeURIComponent(ask.words)}&filter.advanced=${encodeURIComponent(ask.phases.map((p) => `AREA[Phase]PHASE${p}`).join(" OR "))}` +
    `${status ? `&filter.overallStatus=${encodeURIComponent(status)}` : ""}&pageSize=50`;
}

export function phaseTrialsAnswer(subject: string, ask: PhaseAsk, total: number, trials: Trial[], now = new Date()): ResearchResult {
  const kind = `${ask.status ? `${ask.status} ` : ""}Phase ${ask.phases.join(" or ")}`;
  const drugs = ask.words.split(" ").filter((w) => DRUG.test(w)).map((w) => w.toLowerCase());
  if (drugs.length && trials.length) {
    // The registry matches words anywhere in a record: a tributyrin trial was given as one of donanemab (2026-12-31).
    const names = (t: Trial): boolean => { const s = `${t.title} ${t.acronym ?? ""} ${(t.interventions ?? []).join(" ")}`.toLowerCase(); return drugs.some((d) => s.includes(d)); };
    const of = trials.filter(names);
    // The total stays the registry's own count of the words.
    trials = of;
  }
  if (!trials.length) {
    return { subject, trials: [], citations: [], verdict: "no_evidence", confidence: 0.6, brief: `ClinicalTrials.gov returned no ${kind} trial for these words.`,
      reason: `ClinicalTrials.gov returned no ${kind} trial whose record holds all of the words "${ask.words}". That is one registry searched by those words; it does not show that no such trial exists elsewhere or under another name.` };
  }
  const words = ask.words.toLowerCase().split(" ");
  const named = (t: Trial): number => { const s = `${t.title} ${t.conditions.join(" ")} ${(t.interventions ?? []).join(" ")} ${t.sponsor ?? ""}`.toLowerCase(); return words.filter((w) => (w.length > 3 ? s.includes(w) : new RegExp(`(?<![\\p{L}\\p{N}])${w}(?![\\p{L}\\p{N}])`, "u").test(s))).length; };
  // Those about the subject before those that mention it, the phase asked before a combined one, finished before running.
  const exact = (t: Trial): number => Number(ask.phases.some((p) => t.phase === `Phase ${p}`));
  const ranked = trials.map((t, i) => ({ t, i, n: named(t) })).sort((a, b) => b.n - a.n || exact(b.t) - exact(a.t) || Number(b.t.status === "completed") - Number(a.t.status === "completed") || a.i - b.i);
  const about = ranked.filter((x) => x.n === ranked[0]!.n).map((x) => x.t);
  // A short result is listed whole, less any trial naming nothing asked: "4 trials, the closest being" one of them left
  // three unnamed (29 December review).
  const shown = total <= 8 && trials.length === total ? ranked.filter((x) => x.n > 0 || ranked[0]!.n === 0).map((x) => x.t) : about.slice(0, 5);
  const id = (t: Trial): string => `${t.id} (${[t.acronym, t.phase, t.status, t.results_posted ? "results posted" : null].filter(Boolean).join(", ")})`;
  const lead = `ClinicalTrials.gov lists ${total.toLocaleString("en-US")} ${kind} ${total === 1 ? "trial" : "trials"} matching "${ask.words}"`;
  return {
    subject, trials: shown, citations: [], verdict: "evidence", confidence: 0.9, brief: (ask.count ? `${total.toLocaleString("en-US")} ${kind} ${total === 1 ? "trial matches" : "trials match"} ${ask.words}.` : `${shown[0]!.id}: ${[shown[0]!.acronym, shown[0]!.phase, shown[0]!.status].filter(Boolean).join(", ")}.`).slice(0, 80),
    answer: `${lead}${total > shown.length ? ", the closest being" : ":"} ${shown.map(id).join(", ")}.`,
    reason: `${lead}. ${shown.map((t, i) => `${i + 1}) ${trialSentence(t, now).replace(/^./, (c) => c.toUpperCase())}`).join(" ")} The registry matches the words anywhere in a record, so the total can include trials that only mention them.`,
  };
}
