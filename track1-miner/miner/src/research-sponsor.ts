/**
 * "Will Alligator Bioscience AB's trial show positive results?" names a sponsor and no drug. The registry was searched
 * for the words and only titles naming them were kept, so the sponsor's own trials were dropped and a paper on
 * alligators was cited (2026-12-26). The registry has a sponsor field; it is asked instead. Pure except for the read.
 */
import { otherTrials, outcomeLead, trialSentence, type Trial } from "./trial-record";

const SPONSOR =
  /\b([A-Z][\w&.-]*(?:\s+[A-Z][\w&.-]*){0,3}?\s+(?:Biosciences?|Biotherapeutics|Therapeutics|Pharmaceuticals?|Pharma|Biotechnology|Biotech|Biopharma(?:ceuticals?)?))(?:,?\s+(?:AB|Inc\.?|LTD\.?|Ltd\.?|Co\.?|AG|SA|PLC))*['’]s?\s+(?:[a-z]+\s+)?trials?\b/;

export function sponsorOnly(question: string): string | null {
  if (/\bNCT\d{8}\b/i.test(question)) return null;
  return SPONSOR.exec(question)?.[1]?.replace(/^(?:Will|Can|Does|Is|Was)\s+/, "") ?? null;
}

/**
 * "Will AstraZeneca's ovarian cancer trial succeed?": the owner, and what is asked about it. Without this the registry was
 * searched for the company's name as a word, and GSK's EMBOLD trials were answered with a 2014 vaccine study. Pure.
 */
export function ownerAsk(question: string): { sponsor: string; about: string } | null {
  const m = /^\s*(?:Will|Did|Does|Do|Has|Have|Is|Are|Was|Can|Could)\s+((?:[A-Z][\w&.-]*|&)(?:\s+(?:[A-Z][\w&.-]*|&)){0,4}?)(?:,?\s+(?:AB|AG|SA|SE|NV|PLC|plc|GmbH|Inc\.?|LTD\.?|Ltd\.?|LLC|Co\.?))*['’]s?\s+(.+?)[?.\s]*$/.exec(question);
  if (!m || !/\b(?:trials?|stud(?:y|ies)|drug|vaccine|therapy|treat|efficacy|endpoints?|clinical|patients?)\b/i.test(m[2]!)) return null;
  const about = m[2]!.replace(/\b(?:its|their|main|key|promise|promising|goals?|endpoints?|effectiveness|effective|recruit\w*|participants|data|long-term|similarity|complete[ds]?|outcomes?|by \d{4})\b/gi, " ").replace(/['’]s\b/g, "").replace(/\s+/g, " ").trim();
  return { sponsor: m[1]!, about };
}

export function sponsorReason(sponsor: string, total: number, trials: Trial[]): { answer: string; reason: string } {
  const t = trials[0]!;
  const count = total === 1 ? `ClinicalTrials.gov lists one trial sponsored by or with ${sponsor}.`
    : `ClinicalTrials.gov lists ${total} registered trials sponsored by or with ${sponsor}; this is the one updated most recently, and the question names none.`;
  const answer = `${outcomeLead(t)} the ${trialSentence(t)} ${count}`;
  const also = otherTrials(trials.slice(1));
  return { answer, reason: `${answer}${also ? ` ${also}` : ""} No outcome is predicted here.` };
}
