/**
 * VULNERABILITY_TRIAGE — which of these CVEs to fix first, and by when.
 *
 * A severity score says how bad a flaw could be, not what to do first. This puts
 * each CVE through the table CISA published for that decision (bod-timeline.ts),
 * with every input read from the body that owns it: KEV membership from CISA's
 * catalogue, automatable and technical impact from CISA's record inside the CVE
 * entry (Vulnrichment), CVSS from the NVD, and the chance of exploitation from
 * FIRST's EPSS. Whether the asset faces the internet only the caller knows, so
 * when it is not said both outcomes are given and the list is ordered as if it did.
 *
 * Inside one timeline the order is: critical asset, known ransomware use, EPSS,
 * then CVSS. That tie-break is this service's own and is named as such.
 */
import { DIRECTIVE_URL, timelines, type Facts, type Timeline } from "./bod-timeline";
import { lookupCve, nvdMirror, pickSeverity } from "./cve";
import { epssScores, kevCatalogue, type Epss, type Kev, type KevEntry } from "./exploit-feeds";
import { byCallerRule, callerRule, nameToCve } from "./triage-rule";
import { findings, unreadIds, type Finding } from "./vuln-findings";
import { within } from "./within";

const MAX = 15;
/** A score still unread after this is said to be unread: the NVD, its mirror and the CVE Program in turn could take 15 s. */
const SCORE_MS = 8_000;
/** With more CVEs than this the NVD itself is not asked: it allows five anonymous requests in thirty seconds. */
const ASK_NVD = 3;
const UNREAD: Score = { state: "unread", score: null, version: null, severity: null, by: null };
const TIMEOUT_MS = Number(process.env.CVE_RECORD_TIMEOUT_MS ?? 4_500);

export interface Ssvc { exploitation: string | null; automatable: boolean | null; total_impact: boolean | null }
export interface Score { state: "scored" | "unscored" | "rejected" | "not_found" | "unread"; score: number | null; version: string | null; severity: string | null; by: string | null }

export interface Triaged {
  rank: number;
  cve_id: string;
  remediate: string;
  days: number | null;
  forensic_triage: boolean;
  /** The other end when a fact is unknown, e.g. the exposure was not stated. */
  at_latest?: string;
  cvss_base_score: number | null;
  cvss_version: string | null;
  severity: string | null;
  known_exploited: boolean | null;
  kev_added?: string;
  /** The date CISA itself set for this CVE when it listed it. */
  kev_due?: string | null;
  ransomware_use?: boolean;
  automatable: boolean | null;
  technical_impact: "total" | "partial" | null;
  epss_probability: number | null;
  epss_percentile: number | null;
  internet_facing: boolean | null;
  critical_asset: boolean;
  not_read?: string[];
}

export interface TriageResult {
  cve_id: string | null;
  cvss_base_score: number | null;
  priority_order: string[];
  findings: Triaged[];
  excluded?: Array<{ cve_id: string; why: string }>;
  kev_catalogue_date?: string | null;
  epss_date?: string | null;
  method?: string;
  method_url?: string;
  verdict: "ranked" | "partial" | "no_valid_cve" | "insufficient_input" | "unknown";
  confidence: number;
  /** The order, every deadline and every identifier left out: what the short default answer serves. */
  answer?: string;
  reason: string;
  error?: string;
}

const METHOD = "CISA BOD 26-04, Table 1 (public exposure, KEV, automatable, technical impact); ties by critical asset, ransomware use, EPSS, CVSS (LiveCert's order)";

/** CISA's decision points inside a CVE record, or nulls where CISA has not assessed it. Pure. */
export function readSsvc(record: unknown): Ssvc {
  const adp = (record as { containers?: { adp?: Array<{ metrics?: Array<{ other?: { type?: string; content?: { options?: Array<Record<string, string>> } } }> }> } })?.containers?.adp ?? [];
  const options = adp.flatMap((a) => a.metrics ?? []).find((m) => m.other?.type === "ssvc")?.other?.content?.options ?? [];
  const get = (name: string): string | null => options.map((o) => o[name]).find((v) => typeof v === "string")?.toLowerCase() ?? null;
  const auto = get("Automatable"), impact = get("Technical Impact");
  return { exploitation: get("Exploitation"), automatable: auto === "yes" ? true : auto === "no" ? false : null, total_impact: impact === "total" ? true : impact === "partial" ? false : null };
}

/** CISA's assessment, null when the record was not read, "absent" when the CVE Program has no such record. */
async function ssvcOf(id: string): Promise<Ssvc | null | "absent"> {
  try {
    const r = await fetch(`https://cveawg.mitre.org/api/cve/${encodeURIComponent(id)}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    return r.ok ? readSsvc(await r.json()) : r.status === 404 ? "absent" : null;
  } catch {
    return null;
  }
}

/** The NVD's score, v3.x where it has one: the mirror of the NVD's records first, since the NVD refuses bursts. */
async function scoreOf(id: string, askNvd: boolean): Promise<Score> {
  const copy = await nvdMirror(id) as { vulnStatus?: string; metrics?: Parameters<typeof pickSeverity>[0] } | null;
  if (copy && copy.vulnStatus !== "Rejected") {
    const s = pickSeverity(copy.metrics, "3");
    return s ? { state: "scored", score: s.score, version: s.version, severity: s.severity.toLowerCase(), by: s.source } : { state: "unscored", score: null, version: null, severity: null, by: null };
  }
  if (copy) return { state: "rejected", score: null, version: null, severity: null, by: null };
  if (!askNvd) return UNREAD;
  const r = await lookupCve(id, "3");
  const state = r.verdict === "rejected" || r.verdict === "not_found" || r.verdict === "unscored" ? r.verdict : r.cvss_score != null ? "scored" : "unread";
  return { state, score: r.cvss_score ?? null, version: r.cvss_version ?? null, severity: r.severity?.toLowerCase() ?? null, by: r.scored_by ?? null };
}

export interface Evidence { finding: Finding; score: Score; ssvc: Ssvc | null; kev: KevEntry | null | undefined; epss: Epss | null | undefined }

/** One finding with its timeline. `kev` and `epss` are undefined when that source was not read. Pure. */
function triageOne(e: Evidence): { row: Omit<Triaged, "rank">; most: Timeline } {
  const known = e.kev === undefined ? null : e.kev !== null;
  const facts: Facts = { exposed: e.finding.exposed, kev: known, automatable: e.ssvc?.automatable ?? null, total_impact: e.ssvc?.total_impact ?? null };
  const { most, least } = timelines(facts);
  const notRead = [...(e.kev === undefined ? ["CISA KEV"] : []), ...(e.ssvc === null ? ["CISA Vulnrichment"] : []), ...(e.epss === undefined ? ["FIRST EPSS"] : []), ...(e.score.state === "unread" ? ["NVD"] : [])];
  return { most, row: {
    cve_id: e.finding.cve_id, remediate: most.label, days: most.days, forensic_triage: most.forensic_triage,
    ...(least.urgency !== most.urgency ? { at_latest: least.label } : {}),
    cvss_base_score: e.score.score, cvss_version: e.score.version, severity: e.score.severity,
    known_exploited: known, ...(e.kev ? { kev_added: e.kev.added, kev_due: e.kev.due, ransomware_use: e.kev.ransomware } : {}),
    automatable: facts.automatable, technical_impact: facts.total_impact === null ? null : facts.total_impact ? "total" : "partial",
    epss_probability: e.epss?.probability ?? null, epss_percentile: e.epss?.percentile ?? null,
    internet_facing: e.finding.exposed, critical_asset: e.finding.critical, ...(notRead.length ? { not_read: notRead } : {}),
  } };
}

const say = (r: Omit<Triaged, "rank">): string => {
  const bits = [
    r.known_exploited ? `in CISA's exploited catalogue since ${r.kev_added}${r.ransomware_use ? ", with ransomware use" : ""}` : r.known_exploited === false ? "not in CISA's exploited catalogue" : "exploited-catalogue status unread",
    ...(r.automatable === null ? ["automation and impact not assessed by CISA"] : [`${r.automatable ? "automatable" : "not automatable"}, ${r.technical_impact ?? "unassessed"} impact`]),
    r.epss_probability === null ? "no EPSS score" : `EPSS ${r.epss_probability > 0.999 ? "above 99.9" : (r.epss_probability * 100).toFixed(r.epss_probability < 0.01 ? 2 : 1)}%`,
    r.cvss_base_score === null ? "no CVSS score" : `CVSS ${r.cvss_version} ${r.cvss_base_score.toFixed(1)}${r.severity ? ` ${r.severity}` : ""}`,
  ];
  return bits.join("; ");
};

/** The ranked answer from what was read. Pure. */
export function rankFindings(evidence: Evidence[], kev: Kev | null, dropped: string[], unread: Array<{ cve_id: string; why: string }> = []): TriageResult {
  const invalid = evidence.filter((e) => e.score.state === "rejected" || e.score.state === "not_found")
    .map((e) => ({ cve_id: e.finding.cve_id, why: e.score.state === "rejected" ? "the CVE was rejected (withdrawn)" : "no published record in the NVD or the CVE Program" }));
  const excluded = [...invalid, ...dropped.map((cve_id) => ({ cve_id, why: `not triaged: only the first ${MAX} CVEs are` })), ...unread];
  const live = evidence.filter((e) => !invalid.some((x) => x.cve_id === e.finding.cve_id)).map(triageOne);
  const dates = { kev_catalogue_date: kev?.released.slice(0, 10) ?? null, epss_date: evidence.map((e) => e.epss?.date).find(Boolean) ?? null };
  if (!live.length) {
    return { cve_id: null, cvss_base_score: null, priority_order: [], findings: [], excluded, ...dates, verdict: "no_valid_cve", confidence: 0.9,
      reason: `Nothing to prioritise: ${excluded.map((x) => `${x.cve_id} (${x.why})`).join(", ")}.` };
  }
  if (live.every((l) => (l.row.not_read?.length ?? 0) >= 4)) {
    return { cve_id: null, cvss_base_score: null, priority_order: [], findings: [], verdict: "unknown", confidence: 0, error: "upstream_unavailable",
      reason: "Unknown: none of CISA, FIRST or the NVD answered, so these CVEs were not prioritised. This is an outage, not a low risk." };
  }
  live.sort((a, b) => a.most.urgency - b.most.urgency || Number(b.row.critical_asset) - Number(a.row.critical_asset) || Number(b.row.ransomware_use ?? false) - Number(a.row.ransomware_use ?? false)
    || (b.row.epss_probability ?? -1) - (a.row.epss_probability ?? -1) || (b.row.cvss_base_score ?? -1) - (a.row.cvss_base_score ?? -1) || a.row.cve_id.localeCompare(b.row.cve_id));
  const rows: Triaged[] = live.map((l, i) => ({ rank: i + 1, ...l.row }));
  const top = rows[0]!;
  const gaps = [...new Set(rows.flatMap((r) => r.not_read ?? []))];
  const unstated = rows.some((r) => r.internet_facing === null);
  const when = (r: Triaged): string => (r.at_latest ? `${r.remediate} (${r.internet_facing === null ? "if internet-facing" : "at the earliest"}; ${r.at_latest} ${r.internet_facing === null ? "if not" : "at the latest"})` : r.remediate);
  const lead = rows.length === 1
    ? `${top.cve_id}${top.cvss_base_score === null ? "" : ` has a CVSS ${top.cvss_version} base score of ${top.cvss_base_score.toFixed(1)} and`} should be fixed ${when(top)} by CISA's BOD 26-04 timelines: ${say(top)}.`
    : `Fix ${top.cve_id} first, ${when(top)} by CISA's BOD 26-04 timelines: ${say(top)}.`;
  const rest = rows.slice(1).map((r) => `${r.rank}) ${r.cve_id}, ${when(r)}: ${say(r)}`);
  const answer = [lead,
    ...(rows.length > 1 ? [`Then ${rows.slice(1).map((r) => `${r.cve_id} ${when(r)}`).join("; ")}.`] : []),
    ...(excluded.length ? [`Left out: ${excluded.map((x) => `${x.cve_id}, ${x.why}`).join("; ")}.`] : []),
    ...(unstated ? ["The order assumes the assets face the internet, which was not stated."] : [])].join(" ");
  const parts = [lead, ...(rest.length ? [`Then ${rest.join(". ")}.`] : []),
    ...(excluded.length ? [`Left out: ${excluded.map((x) => `${x.cve_id}, ${x.why}`).join("; ")}.`] : []),
    ...(unstated ? ["Whether the asset faces the internet was not stated, so the order assumes it does."] : []),
    ...(gaps.length ? [`Not read this time: ${gaps.join(", ")}; the order may change once it is.`] : []),
    "The timelines bind US federal agencies and are a yardstick for others; confirm that the affected version is installed."];
  return { cve_id: top.cve_id, cvss_base_score: top.cvss_base_score, priority_order: rows.map((r) => r.cve_id), findings: rows, excluded, ...dates,
    method: METHOD, method_url: DIRECTIVE_URL, verdict: gaps.length || dropped.length ? "partial" : "ranked", confidence: gaps.length ? 0.6 : unstated ? 0.85 : 0.95, answer, reason: parts.join(" ") };
}

export async function triageVulnerabilities(question: string, cveParam = "", exposedParam = ""): Promise<TriageResult> {
  const asked = cveParam && !question.toUpperCase().includes(cveParam.trim().toUpperCase()) ? `${cveParam}\n${question}` : question || cveParam;
  const text = nameToCve(asked);
  const all = findings(text, exposedParam);
  const unread = unreadIds(nameToCve(question), nameToCve(cveParam));
  if (!all.length) {
    return { cve_id: null, cvss_base_score: null, priority_order: [], findings: [], ...(unread.length ? { excluded: unread } : {}), verdict: "insufficient_input", confidence: 0, error: "no_cve",
      reason: unread.length ? `Nothing was triaged: ${unread.map((x) => `${x.cve_id}, ${x.why}`).join("; ")}.` : "No CVE identifier was found. List the findings to rank, such as \"CVE-2021-44228 on an internet-facing server; CVE-2023-50387 on an internal resolver\"." };
  }
  const list = all.slice(0, MAX);
  const [kev, epss, scores, ssvc] = await Promise.all([
    kevCatalogue(), epssScores(list.map((f) => f.cve_id)), Promise.all(list.map((f) => within(scoreOf(f.cve_id, list.length <= ASK_NVD), SCORE_MS, UNREAD))), Promise.all(list.map((f) => ssvcOf(f.cve_id))),
  ]);
  const ranked = rankFindings(list.map((finding, i) => ({ finding,
    // No NVD answer and no CVE Program record: the identifier is not published, so it must not be ranked as a real flaw.
    score: ssvc[i] === "absent" && scores[i]!.state === "unread" ? { ...scores[i]!, state: "not_found" } : scores[i]!,
    ssvc: ssvc[i] === "absent" ? { exploitation: null, automatable: null, total_impact: null } : ssvc[i] as Ssvc | null,
    kev: kev ? kev.entries.get(finding.cve_id) ?? null : undefined, epss: epss ? epss.get(finding.cve_id) ?? null : undefined })), kev, all.slice(MAX).map((f) => f.cve_id), unread);
  const rule = callerRule(text);
  return rule ? byCallerRule(ranked, rule) : ranked;
}
