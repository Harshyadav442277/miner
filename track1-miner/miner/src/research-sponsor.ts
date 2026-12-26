/**
 * "Will Alligator Bioscience AB's trial show positive results?" names a sponsor and no drug. The registry was searched
 * for the words and only titles naming them were kept, so the sponsor's own trials were dropped and a paper on
 * alligators was cited (2026-12-26). The registry has a sponsor field; it is asked instead. Pure except for the read.
 */
const SPONSOR =
  /\b([A-Z][\w&.-]*(?:\s+[A-Z][\w&.-]*){0,3}?\s+(?:Biosciences?|Biotherapeutics|Therapeutics|Pharmaceuticals?|Pharma|Biotechnology|Biotech|Biopharma(?:ceuticals?)?))(?:,?\s+(?:AB|Inc\.?|LTD\.?|Ltd\.?|Co\.?|AG|SA|PLC))*['’]s?\s+(?:[a-z]+\s+)?trials?\b/;

export function sponsorOnly(question: string): string | null {
  if (/\bNCT\d{8}\b/i.test(question)) return null;
  return SPONSOR.exec(question)?.[1]?.replace(/^(?:Will|Can|Does|Is|Was)\s+/, "") ?? null;
}

export interface SponsorTrial { id: string; title: string; status: string; phase: string | null; completion: string | null; conditions: string[] }

export function sponsorReason(sponsor: string, total: number, trials: SponsorTrial[]): string {
  const [t] = trials;
  const lead = total === 1 ? "one registered trial" : `${total} registered trials, the most recently updated being`;
  const said = `ClinicalTrials.gov lists ${lead}${total === 1 ? "," : ""} ${t!.id}, a ${t!.phase ? `${t!.phase} ` : ""}study titled "${t!.title}", currently ${t!.status}${t!.completion ? `, primary completion ${t!.completion}` : ""}, sponsored by or with ${sponsor}.`;
  return `${said} The question names no particular trial, and no outcome is predicted here.`;
}
