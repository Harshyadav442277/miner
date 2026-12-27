/** "Find clinical trials for CRISPR": a list from the registry, those that name the subject first. Pure. */
import { trialSentence, type Trial } from "./trial-record";
import type { ResearchResult } from "./research";

export interface TrialList { about: string; recruiting: boolean }

const LIST = /^(?:please\s+)?(?:(?:can|could)\s+you\s+)?(?:find|list|show|search(?:\s+for)?|give|get|look\s+up|what|which|are\s+there(?:\s+any)?)\s+(?:me\s+)?(?:are\s+)?(?:the\s+|any\s+|all\s+|some\s+)?((?:(?:current(?:ly)?|active(?:ly)?|open|ongoing|recruiting|registered|new|latest|recent)\s+){0,2})(?:clinical\s+)?(?:trials|studies)\s+(?:(?:are\s+)?(recruiting)\s+)?(?:for|on|of|about|using|in|into|testing|involving|with)\s+(.{2,80}?)\s*[?.]*$/i;

// "How many clinical trials study semaglutide for obesity?" answered that no trial was found (production, 2026-12-27).
const COUNT = /^how\s+many\s+((?:(?:current(?:ly)?|active(?:ly)?|open|ongoing|recruiting|registered)\s+){0,2})(?:clinical\s+)?(?:trials|studies)\s+(?:are\s+(?:there\s+|currently\s+)?)?(?:(?:registered|listed)\s+)?(?:(recruiting)\s+)?(?:for|on|of|about|using|testing|involving|study|studying|investigate|investigating|test)\s+(.{2,80}?)\s*[?.]*$/i;
/** A year or a phase in the subject asks for a filtered count, which a word search would not give. */
const FILTERED = /\b(?:(?:19|20)\d\d|phase|completed|terminated|since|before|after)\b/i;

export function trialListAsked(question: string): TrialList | null {
  const q = question.trim();
  const counted = COUNT.exec(q);
  if (counted && (FILTERED.test(counted[3]!) || /\brecruiting$/i.test(counted[3]!))) return null;
  const m = counted ?? LIST.exec(q);
  if (!m || !/\btrials?\b/i.test(question) || /\bNCT\d{8}\b/i.test(question)) return null;
  const about = m[3]!.replace(/^(?:the|a|an)\s+/i, "").trim();
  return about.split(/\s+/).length <= 8 ? { about, recruiting: Boolean(m[2]) || /recruiting|open/i.test(m[1] ?? "") } : null;
}

export function trialListAnswer(subject: string, ask: TrialList, total: number, trials: Trial[], now = new Date()): ResearchResult {
  const words = ask.about.toLowerCase().match(/[a-z0-9][a-z0-9-]{2,}/g) ?? [];
  const named = (t: Trial): number => words.filter((w) => `${t.title} ${t.conditions.join(" ")}`.toLowerCase().includes(w)).length;
  const kind = ask.recruiting ? "recruiting studies" : "registered studies";
  if (!trials.length) {
    return { subject, trials: [], citations: [], verdict: "no_evidence", confidence: 0.7, reason: `ClinicalTrials.gov lists no ${kind} for "${ask.about}".` };
  }
  const top = trials.map((t, i) => ({ t, i, n: named(t) })).sort((a, b) => b.n - a.n || a.i - b.i).slice(0, 5);
  const shown = (top[0]!.n ? top.filter((x) => x.n) : top).map((x) => x.t);
  const lead = `ClinicalTrials.gov lists ${total.toLocaleString("en-US")} ${total === 1 ? kind.replace("studies", "study") : kind} for "${ask.about}"`;
  return {
    subject, trials: shown, citations: [], verdict: "evidence", confidence: 0.9, brief: `${total.toLocaleString("en-US")} ${kind} for ${ask.about}.`.slice(0, 80),
    answer: `${lead}, including ${shown.map((t) => `${t.id}${t.phase ? ` (${t.phase}, ${t.status})` : ` (${t.status})`}`).join(", ")}.`,
    reason: `${lead}. ${shown.map((t, i) => `${i + 1}) ${trialSentence(t, now).replace(/^./, (c) => c.toUpperCase())}`).join(" ")} The registry matches the words anywhere in a record, so the total can include studies that only mention them.`,
  };
}
