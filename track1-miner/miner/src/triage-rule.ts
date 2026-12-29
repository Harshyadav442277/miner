/**
 * Two things a triage question says in words: a flaw by its common name, and the caller's own rule for the order.
 * Pure.
 */
import type { TriageResult } from "./vuln-triage";

/** Names their finders or the press gave, each with the CVE it stands for. The longer name is listed before the one inside it. */
const NAMES: Array<[RegExp, string]> = [
  [/\blog4\s?shell\b/i, "CVE-2021-44228"], [/\btext4\s?shell\b/i, "CVE-2022-42889"], [/\bspring4\s?shell\b/i, "CVE-2022-22965"], [/\breact2\s?shell\b/i, "CVE-2025-55182"],
  [/\bheartbleed\b/i, "CVE-2014-0160"], [/\bcitrix\s?bleed\s?2\b/i, "CVE-2025-5777"], [/\bcitrix\s?bleed\b(?!\s?2)/i, "CVE-2023-4966"], [/\bshellshock\b/i, "CVE-2014-6271"],
  [/\beternal\s?blue\b/i, "CVE-2017-0144"], [/\bbluekeep\b/i, "CVE-2019-0708"], [/\bsmbghost\b/i, "CVE-2020-0796"], [/\bzerologon\b/i, "CVE-2020-1472"],
  [/\bprint\s?nightmare\b/i, "CVE-2021-34527"], [/\bproxylogon\b/i, "CVE-2021-26855"], [/\bproxyshell\b/i, "CVE-2021-34473"], [/\btoolshell\b/i, "CVE-2025-53770"],
  [/\bfollina\b/i, "CVE-2022-30190"], [/\bdirty\s?pipe\b/i, "CVE-2022-0847"], [/\bdirty\s?cow\b/i, "CVE-2016-5195"], [/\bpwnkit\b/i, "CVE-2021-4034"],
  [/\bbaron\s?samedit\b/i, "CVE-2021-3156"], [/\blooney\s?tunables\b/i, "CVE-2023-4911"], [/\bregresshion\b/i, "CVE-2024-6387"], [/\bkeytrap\b/i, "CVE-2023-50387"],
  [/\bhttp\/?2\s+rapid\s+reset\b/i, "CVE-2023-44487"], [/\bxz(?:\s+utils)?\s+backdoor\b/i, "CVE-2024-3094"],
];

/** The question with each common name followed by its CVE, unless the CVE is written already. */
export function nameToCve(text: string): string {
  return NAMES.reduce((t, [name, id]) => (t.toUpperCase().includes(id) ? t : t.replace(name, (m) => `${m} ${id}`)), text);
}

export interface RuleRow { cve_id: string; score: number; cost: number; product: number }

const RULE = /\b(?:score|cvss|severity)\b[^.?]{0,30}?(?:\bmultiplied\s+by\b|\btimes\b|\s[x×*]\s)[^.?]{0,60}\b(?:cost|costs|downtime|loss|revenue)\b/i;

/** "We triage on score multiplied by what an hour of downtime costs", with a score and a cost beside every CVE; else null. */
export function callerRule(text: string): RuleRow[] | null {
  if (!RULE.test(text)) return null;
  const marks = [...text.matchAll(/\bCVE-\d{4}-\d{4,}\b/gi)];
  const rows = marks.map((m, i) => {
    const said = text.slice(m.index + m[0].length, marks[i + 1]?.index ?? text.length).split(/[;\n]|\.\s/)[0]!;
    const score = /\bCVSS\b\s*(?:v?\d\.\d\s+)?(?:base\s+)?(?:score\s*)?(?:of\s+|:\s*)?(\d{1,2}(?:\.\d)?)\b/i.exec(said)?.[1];
    const cost = /(?:\$|\bUSD\s?|€|\bEUR\s?)\s?(\d[\d,]*(?:\.\d+)?)|\b(\d[\d,]*(?:\.\d+)?)\s*(?:USD|dollars|EUR|euros)\b/i.exec(said);
    const c = Number((cost?.[1] ?? cost?.[2] ?? "").replace(/,/g, ""));
    return { cve_id: m[0].toUpperCase(), score: Number(score), cost: c, product: Math.round(Number(score) * c * 100) / 100 };
  });
  const whole = rows.length > 1 && rows.every((r) => r.score > 0 && r.score <= 10 && r.cost > 0) && new Set(rows.map((r) => r.cve_id)).size === rows.length;
  return whole ? rows.sort((a, b) => b.product - a.product) : null;
}

const n = (v: number): string => v.toLocaleString("en-US");

/** The same findings in the caller's order, with the arithmetic shown and what the registers say beside it. */
export function byCallerRule(result: TriageResult, rule: RuleRow[]): TriageResult {
  const order = rule.map((r) => r.cve_id);
  if (result.findings.length !== rule.length || !result.findings.every((f) => order.includes(f.cve_id))) return result;
  const theirs = result.priority_order;
  const findings = order.map((id, i) => ({ ...result.findings.find((f) => f.cve_id === id)!, rank: i + 1 }));
  const differs = findings.filter((f, i) => f.cvss_base_score !== null && f.cvss_base_score !== rule[i]!.score)
    .map((f) => `the NVD scores ${f.cve_id} ${f.cvss_base_score!.toFixed(1)}, not ${rule.find((r) => r.cve_id === f.cve_id)!.score}`);
  const exploited = findings.filter((f) => f.known_exploited).map((f) => f.cve_id);
  const reason = [
    `By your rule, score times downtime cost an hour, fix ${order[0]} first: ${rule.map((r, i) => `${i + 1}) ${r.cve_id}, ${r.score} x ${n(r.cost)} = ${n(r.product)}`).join("; ")}.`,
    ...(differs.length ? [`The order uses the scores you gave; ${differs.join("; ")}.`] : []),
    ...(exploited.length ? [`The rule leaves out exploitation: ${exploited.join(", ")} ${exploited.length > 1 ? "are" : "is"} in CISA's exploited catalogue.`] : []),
    ...(theirs[0] !== order[0] ? [`CISA's BOD 26-04 timelines would put ${theirs[0]} first.`] : []),
    ...(result.excluded?.length ? [`Left out: ${result.excluded.map((x) => `${x.cve_id}, ${x.why}`).join("; ")}.`] : []),
  ].join(" ");
  // The answer written for CISA's order is not the answer to the caller's.
  const { answer: _cisa, ...rest } = result;
  return { ...rest, cve_id: order[0]!, cvss_base_score: findings[0]!.cvss_base_score, priority_order: order, findings, method: "the caller's rule: stated score x stated downtime cost an hour", reason };
}
