/**
 * CISA's published remediation timelines: Table 1 of Binding Operational
 * Directive 26-04, "Prioritizing Security Updates Based on Risk" (10 June 2026),
 * read from cisa.gov on 2026-12-25 and checked against the figure beside it.
 *
 * Four facts decide: is the asset publicly exposed, is the CVE in the KEV
 * catalogue, can an attacker automate the exploit, and does it give total or
 * partial control. The directive binds US federal civilian agencies; anyone else
 * can use it as a published yardstick, which is all this module claims.
 */
export const DIRECTIVE_URL = "https://www.cisa.gov/news-events/directives/bod-26-04-prioritizing-security-updates-based-risk";

export interface Facts { exposed: boolean | null; kev: boolean | null; automatable: boolean | null; total_impact: boolean | null }
/** `days` null is "fix on system upgrade". Lower `urgency` comes first. */
export interface Timeline { urgency: 1 | 2 | 3 | 4 | 5; days: number | null; forensic_triage: boolean; label: string }

const T: Record<Timeline["urgency"], Timeline> = {
  1: { urgency: 1, days: 3, forensic_triage: true, label: "within 3 days, with forensic triage" },
  2: { urgency: 2, days: 3, forensic_triage: false, label: "within 3 days" },
  3: { urgency: 3, days: 14, forensic_triage: false, label: "within 14 days" },
  4: { urgency: 4, days: 60, forensic_triage: false, label: "within 60 days" },
  5: { urgency: 5, days: null, forensic_triage: false, label: "at the next system upgrade" },
};

/** Table 1, keyed exposed, KEV, automatable, total control (Y or N each). */
const TABLE: Record<string, Timeline["urgency"]> = {
  YYYY: 1, YYYN: 2, YYNY: 1, YYNN: 3, YNYY: 2, YNYN: 3, YNNY: 3, YNNN: 4,
  NYYY: 1, NYYN: 3, NYNY: 3, NYNN: 3, NNYY: 4, NNYN: 4, NNNY: 5, NNNN: 5,
};

/**
 * The timelines the known facts allow: one when they settle it, else the most and the least urgent over every value the
 * unknown facts could take. Pure.
 */
export function timelines(f: Facts): { most: Timeline; least: Timeline } {
  const options = (v: boolean | null): string[] => (v === null ? ["Y", "N"] : [v ? "Y" : "N"]);
  const all: number[] = [];
  for (const e of options(f.exposed)) for (const k of options(f.kev)) for (const a of options(f.automatable)) for (const t of options(f.total_impact)) all.push(TABLE[e + k + a + t]!);
  return { most: T[Math.min(...all) as Timeline["urgency"]], least: T[Math.max(...all) as Timeline["urgency"]] };
}
