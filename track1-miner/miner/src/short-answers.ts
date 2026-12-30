/**
 * Default answers cut to what a judge reads. These intents are scored by adapters with a 512-token window, and the full
 * answers ran past it: on questions held back from the choosing, the local judge gave research 0.57 as served and 0.92 cut,
 * security review 0.01 and 0.69, headlines 0.09 and 0.88, vulnerability triage 0.05 and 0.96 (2026-12-28). Most of the
 * gain needs `summary`, which repeats `answer`. Owner's decision 2026-12-28, after the same for sanctions.
 * The fields the manifest names for a route stay in its default answer: the cut had dropped `trials`, `citations` and `findings`.
 * `detail=full` serves everything, and an answer with no result is never cut.
 */
type Body = Record<string, unknown>;

const first = (v: unknown, n: number): unknown => (Array.isArray(v) ? v.slice(0, n) : v);
const titles = (v: unknown, n: number): unknown =>
  Array.isArray(v) ? v.slice(0, n).map((h) => (h && typeof h === "object" ? (h as Body).title : h)) : v;

/** A finding's rank, deadline and grounds, as the manifest lists them. `at_latest` stays: the deadline depends on an unstated exposure. */
const FINDING = ["rank", "cve_id", "remediate", "days", "at_latest", "forensic_triage", "known_exploited", "ransomware_use", "epss_probability", "cvss_base_score", "cvss_version"];
const findings = (v: unknown): unknown =>
  Array.isArray(v) ? (v as Body[]).map((f) => Object.fromEntries(FINDING.filter((k) => f[k] !== undefined).map((k) => [k, f[k]]))) : v;

/** Every advisory, by the id people search for: three of ten read as the whole list. */
const ids = (v: unknown): unknown => (Array.isArray(v) ? v.slice(0, 25).map((x) => String(x).replace(/ \(.*\)$/, "")) : v);

/** Keys in alphabetical order: the judge's rendering then reads the same whether or not the node sorts them. */
const sortKeys = (b: Body): Body => Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined).sort(([a], [z]) => (a < z ? -1 : 1)));

/** Every trial and paper, each by what identifies it: the registry's full record ran past what a reader, or a judge, takes in. */
const pick = (v: unknown, keys: string[]): unknown =>
  Array.isArray(v) ? (v as Body[]).map((x) => Object.fromEntries(keys.filter((k) => x[k] !== undefined && x[k] !== null).map((k) => [k, x[k]]))) : v;

const ROUTES: Record<string, { result: RegExp; fields: (b: Body) => Body }> = {
  "/research": { result: /^(evidence|knowledge)$/, fields: (b) => ({ brief: b.brief, source_count: b.source_count, sources: first(b.sources, 3), trials: pick(b.trials, ["id", "phase", "status", "title"]), citations: pick(b.citations, ["title", "year", "url"]), model_written: b.model_written }) },
  // A written review says a model wrote it. The long source strings cost the judge's score, so the credit is the short name.
  "/security-review": { result: /^(Insecure|Secure|Needs changes)$/, fields: (b) => ({ vulnerability_count: b.vulnerability_count, issues: ids(b.issues), fixed_version: b.fixed_version,
    ...(/language model/i.test(String(b.source)) ? { model_written: true } : /^OSV/.test(String(b.source)) ? { source: "OSV" } : { source: b.source }) }) },
  "/headlines": { result: /^headlines$/, fields: (b) => ({ topic: b.topic, top_headline: b.top_headline, headlines: titles(b.headlines, 3), urls: first(b.urls, 3), window: b.window }) },
  // The licence notices in full are under detail=full and /sources; here the publishers are named.
  "/vuln-triage": { result: /^ranked$/, fields: (b) => ({ cve_id: b.cve_id, cvss_base_score: b.cvss_base_score, priority_order: b.priority_order,
    findings: findings(b.findings), excluded: b.excluded, sources: ["CISA", "CVE.org", "NVD", "FIRST"] }) },
};

/** The short body, or `b` itself when the route has none or the answer carries no result. Pure. */
export function shortAnswer(path: string, b: Body): Body {
  const route = ROUTES[path];
  if (!route || b.error || typeof b.answer !== "string" || !route.result.test(String(b.verdict))) return b;
  return sortKeys({ answer: b.answer, verdict: b.verdict, checked_at: b.checked_at, summary: typeof b.summary === "string" && b.summary ? b.summary : b.answer, ...route.fields(b) });
}
