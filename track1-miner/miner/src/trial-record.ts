/**
 * One ClinicalTrials.gov record and what it says about "will this trial succeed?". The registry cannot say whether a
 * trial will work, and it does say the three things that bear on it: whether the trial is still running and until when,
 * whether it was stopped and why, and whether results are posted. Pure.
 *
 * Until 2026-12-26 the answer gave the study's title and status, and the brief, the one field the intent scores, was the
 * title alone: "Study of Petosemtamab Plus Chemotherapy Versus Cetuximab Plus Chemotherapy" answered no question.
 */
export interface Trial {
  id: string;
  title: string;
  status: string;
  phase: string | null;
  completion: string | null;
  /** The registry's condition list: where a trial names its disease when the title does not (G200). */
  conditions: string[];
  /** What is tested, under every name the record gives it: a title may hold only a code. */
  interventions?: string[];
  acronym?: string | null;
  sponsor?: string | null;
  enrollment?: number | null;
  why_stopped?: string | null;
  /** Whether results are posted on the registry; null when the record did not say. A paper may exist either way. */
  results_posted?: boolean | null;
}

export interface CtStudy {
  hasResults?: boolean;
  protocolSection?: {
    identificationModule?: { nctId?: string; briefTitle?: string; acronym?: string };
    statusModule?: { overallStatus?: string; whyStopped?: string; primaryCompletionDateStruct?: { date?: string } };
    sponsorCollaboratorsModule?: { leadSponsor?: { name?: string } };
    designModule?: { phases?: string[]; enrollmentInfo?: { count?: number } };
    conditionsModule?: { conditions?: string[] };
    armsInterventionsModule?: { interventions?: Array<{ name?: string; otherNames?: string[] }> };
  };
}

/** "NA" is the registry's way of saying a study has no phase, not a phase called NA. */
const humanPhase = (p: string[]): string | null => {
  const n = p.filter((x) => !/^na$/i.test(x)).map((x) => x.replace(/^EARLY_PHASE/i, "Early Phase ").replace(/^PHASE/i, ""));
  return n.length ? `${/^Early/.test(n[0]!) ? "" : "Phase "}${n.join("/")}` : null;
};

export function readTrial(s: CtStudy): Trial | null {
  const p = s.protocolSection;
  const id = p?.identificationModule?.nctId;
  const title = p?.identificationModule?.briefTitle;
  if (!id || !title) return null;
  return {
    id, title,
    status: (p?.statusModule?.overallStatus ?? "unknown").toLowerCase().replace(/_/g, " "),
    phase: humanPhase(p?.designModule?.phases ?? []),
    completion: p?.statusModule?.primaryCompletionDateStruct?.date ?? null,
    conditions: p?.conditionsModule?.conditions ?? [],
    ...(p?.armsInterventionsModule?.interventions?.length ? { interventions: p.armsInterventionsModule.interventions.flatMap((x) => [x.name ?? "", ...(x.otherNames ?? [])]).filter(Boolean) } : {}),
    acronym: p?.identificationModule?.acronym ?? null,
    sponsor: p?.sponsorCollaboratorsModule?.leadSponsor?.name ?? null,
    enrollment: p?.designModule?.enrollmentInfo?.count ?? null,
    why_stopped: p?.statusModule?.whyStopped?.replace(/\s+/g, " ").trim() || null,
    results_posted: typeof s.hasResults === "boolean" ? s.hasResults : null,
  };
}

export const unfinished = (t: Trial): boolean => /^(?:recruiting|not yet recruiting|active not recruiting|enrolling by invitation|suspended)$/.test(t.status);
const stopped = (t: Trial): boolean => t.status === "terminated" || t.status === "withdrawn";
const month = (d: string): string => d.slice(0, 7);

/** "is recruiting 960 participants, with primary completion due 2029-07". */
function state(t: Trial, now: Date): string {
  const n = t.enrollment ? `${t.enrollment.toLocaleString("en-US")} participants` : "participants";
  const past = t.completion ? month(t.completion) < now.toISOString().slice(0, 7) : false;
  const due = !t.completion ? "" : unfinished(t) && !past ? `, with primary completion due ${t.completion}` : `, with primary completion ${past ? "dated" : "due"} ${t.completion}`;
  const said: Record<string, string> = {
    recruiting: `is recruiting ${n}`, "not yet recruiting": "has not started recruiting", "active not recruiting": `is under way and closed to new participants${t.enrollment ? ` (${n})` : ""}`,
    "enrolling by invitation": `is enrolling ${n} by invitation`, completed: `is completed${t.enrollment ? ` (${n})` : ""}`, terminated: "was terminated", withdrawn: "was withdrawn before enrolling anyone",
    suspended: "is suspended", unknown: "has a status the registry calls unknown",
  };
  return `${said[t.status] ?? `is listed as ${t.status}`}${due}${t.why_stopped ? `; reason given: "${t.why_stopped.replace(/[.\s]+$/, "")}"` : ""}`;
}

export function trialSentence(t: Trial, now = new Date()): string {
  const name = t.acronym && !t.title.includes(t.acronym) ? `${t.acronym}, ` : "";
  return `${t.phase ? `${t.phase} trial` : "study"} ${t.id} (${name}"${t.title}")${t.sponsor ? `, sponsored by ${t.sponsor},` : ""} ${state(t, now)}.`;
}

/** What the record says about the outcome, before the record itself. */
export function outcomeLead(t: Trial): string {
  if (stopped(t)) return "It was stopped before completion:";
  if (t.results_posted) return unfinished(t) ? "Results are already posted on ClinicalTrials.gov:" : "It has finished and its results are posted on ClinicalTrials.gov:";
  if (t.results_posted === false) return unfinished(t) ? "Not known yet, with no result posted on ClinicalTrials.gov:" : "ClinicalTrials.gov has no posted result:";
  return unfinished(t) ? "Not known yet:" : "On the registry:";
}

/** The outcome in at most 80 characters, for the one field the intent scores. */
export function trialBrief(t: Trial, forward: boolean, now = new Date()): string {
  const which = `${t.phase ? `${t.phase} trial` : "study"} ${t.id}`;
  const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
  const at = t.completion ? month(t.completion) : null;
  const past = at !== null && at < now.toISOString().slice(0, 7);
  if (!forward) {
    const facts = [t.status, t.phase, t.enrollment ? `${t.enrollment.toLocaleString("en-US")} participants` : null, at ? `${past ? "ended" : "due"} ${at}` : null].filter(Boolean);
    return `${t.id}: ${facts.join(", ")}.`;
  }
  if (stopped(t)) return cap(`${which} was ${t.status}${t.results_posted ? "; results are posted" : ""}.`);
  if (t.results_posted) return cap(`${which} has results posted on ClinicalTrials.gov.`);
  const no = t.results_posted === false ? "No result yet: " : "Not known yet: ";
  if (unfinished(t)) {
    const doing = t.status === "recruiting" ? "is recruiting" : t.status === "not yet recruiting" ? "has not begun" : t.status === "suspended" ? "is suspended" : "is under way";
    return `${no}${which} ${doing}${at && !past ? `, due ${at}` : ""}.`;
  }
  return cap(`${which} ${t.status === "completed" ? `ended${at ? ` ${at}` : ""}` : `is ${t.status}`}${t.results_posted === false ? "; no results posted" : ""}.`);
}

/** Two other finished or stopped trials of the same subject: what is already known bears on what comes next. */
export function otherTrials(rest: Trial[]): string {
  const told = rest.filter((t) => (t.why_stopped || t.results_posted) && /[2-4]/.test(t.phase ?? "")).slice(0, 2);
  if (!told.length) return "";
  return `Also registered: ${told.map((t) => `${t.id} (${t.phase}, ${t.status}${t.why_stopped ? `: "${t.why_stopped.length > 160 ? `${t.why_stopped.slice(0, 157).replace(/\s+\S*$/, "")}…` : t.why_stopped.replace(/[.\s]+$/, "")}"` : ""}${t.results_posted ? `${t.why_stopped ? "," : ""} results posted` : ""})`).join(" and ")}.`.replace(/, results/g, ", results");
}
