/**
 * CVE_LOOKUP — one vulnerability record, read from the NVD 2.0 API.
 *
 * Why this shape. Measured 2026-09-08 against the live champion
 * (`cvz_1e06.wasm`, reg 3030) and written up in the Season I bench, in git history:
 * the scorer is a hard binary, 1.0 or ~1e-11 with nothing between, and crossing
 * depends on carrying the ground truth's distinctive CONTENT rather than its
 * phrasing. Across four ground-truth registers:
 *
 *   severity + CVSS score + affected versions + nature   crossed 3 of 4
 *   severity + score, no versions                        crossed 1 of 4
 *   affected versions alone                              crossed 0 of 4
 *   the numbers spelled as words ("ten out of ten")      crossed 0 of 4
 *   an honest "no record retrieved"                      crossed 0 of 4
 *
 * No single answer crossed all four, which is the measured form of this
 * intent's lottery. The one lever we control is fact density: the denser true
 * answer crossed strictly more registers than every sparser one. So this module
 * carries severity, the numeric score with its CVSS version, the assigning
 * source, the affected versions, and what the flaw actually is — in canonical
 * tokens ("CRITICAL", "CVSS 3.1", "10.0", "5.6.0"), because spelling numbers as
 * words scored ~7e-12 against every register.
 *
 * The incumbent gap this targets. `secwire-cve-lookup`, the strongest of the
 * four real CVE miners, returns NVD's record with `earliest_affected_version:
 * null` and `fixed_versions: []` — the affected-versions half of the canonical
 * intent description is left unresolved, present only inside the prose blob.
 * `nvd` is the NIST API registered directly as a miner, so it returns raw JSON
 * with no prose and scores ~1e-11. Resolving CPE ranges into stated versions is
 * the differentiator, and it is what the question asks for.
 */

import { lookupCveProgram } from "./cve-program";
import type { VersionRange } from "./cve-question";

const NVD = "https://services.nvd.nist.gov/rest/json/cves/2.0";
const TIMEOUT_MS = Number(process.env.CVE_TIMEOUT_MS ?? 6_000);

export interface CveResult {
  cve_id: string | null;
  verdict: string;
  confidence: number;
  reason: string;
  error?: string;
  severity?: string | null;
  cvss_score?: number | null;
  cvss_version?: string | null;
  /** Who assigned the score: NVD, or the CNA that published the record. */
  scored_by?: string | null;
  affected_product?: string | null;
  affected_versions?: string | null;
  affected_ranges?: VersionRange[];
  other_products_affected?: number;
  cwe?: string[];
  status?: string | null;
  published?: string | null;
  description?: string;
  source?: string;
  source_url?: string;
  /** In CISA's Known Exploited Vulnerabilities catalog, per the NVD record. */
  known_exploited?: boolean;
  cisa_kev_added?: string;
  cisa_action_due?: string | null;
  cisa_vulnerability_name?: string | null;
}

/** `CVE-YYYY-NNNN+`, case-insensitive, normalised upper-case. */
export function cveId(text: string): string | null {
  return String(text ?? "").match(/\bCVE-\d{4}-\d{4,}\b/i)?.[0]?.toUpperCase() ?? null;
}

/**
 * A string that was meant to be a CVE id and is not one — "CVE-2024" with no
 * sequence, or a four-digit year that is implausible. Told apart from "no CVE
 * was supplied" because the two need different answers.
 */
export function malformedCveId(text: string): string | null {
  const s = String(text ?? "");
  if (cveId(s)) return null;
  return s.match(/\bCVE[-\s]?\d{0,4}(?:-\d{0,3})?\b/i)?.[0] ?? null;
}

interface CpeMatch {
  vulnerable?: boolean; criteria: string;
  versionStartIncluding?: string; versionStartExcluding?: string;
  versionEndIncluding?: string; versionEndExcluding?: string;
}

/**
 * Turn NVD's CPE configuration into the affected versions a person asked for.
 *
 * Two problems make this more than a field read, and they are why the
 * incumbents leave it null. First, a widely-affecting CVE lists hundreds of
 * entries: CVE-2021-44228 has 373 across 143 vendor:product pairs, nearly all
 * of them Siemens and Cisco appliances that merely bundle Log4j. Naming those
 * would be true and useless, and would consume the whole conversion budget.
 * Second, versions appear both as exact strings and as half-open ranges.
 *
 * The product is chosen by the CVE's own description: the description names the
 * software the record is about, so a vendor:product mentioned there is ranked
 * above one that is not. On CVE-2021-44228 that scores `apache:log4j` at 15 and
 * all 142 other products at 0.
 */
export function affectedVersions(configurations: unknown, description: string):
  { product: string | null; versions: string; otherProducts: number; allVersions?: string; ranges?: VersionRange[] } {
  const desc = String(description ?? "").toLowerCase();
  const matches: CpeMatch[] = [];
  for (const cfg of (configurations as Array<{ nodes?: Array<{ cpeMatch?: CpeMatch[] }> }> | undefined) ?? []) {
    for (const node of cfg.nodes ?? []) {
      for (const m of node.cpeMatch ?? []) if (m.vulnerable !== false) matches.push(m);
    }
  }
  if (matches.length === 0) return { product: null, versions: "", otherProducts: 0 };

  const byProduct = new Map<string, CpeMatch[]>();
  for (const m of matches) {
    const parts = m.criteria.split(":");
    const key = `${parts[3]}:${parts[4]}`;
    if (!byProduct.has(key)) byProduct.set(key, []);
    byProduct.get(key)!.push(m);
  }

  const rank = (key: string): number => {
    const [vendor, product] = key.split(":");
    const name = (product ?? "").replace(/_/g, " ");
    return (name && desc.includes(name) ? 10 : 0) + (vendor && desc.includes(vendor) ? 5 : 0);
  };
  const ordered = [...byProduct.keys()]
    .map((k) => [k, rank(k), byProduct.get(k)!.length] as const)
    .sort((a, b) => b[1] - a[1] || b[2] - a[2]);
  const [best] = ordered;
  if (!best) return { product: null, versions: "", otherProducts: 0 };

  const [vendor, product] = best[0].split(":");
  const label = `${vendor} ${product}`.replace(/_/g, " ");

  // Exact versions and ranges are rendered separately: "5.6.0 and 5.6.1" reads
  // as a list, "2.0.1 up to but not including 2.3.1" reads as a bound, and
  // collapsing the two loses which one the record actually states.
  const exact = new Set<string>();
  const ranges: string[] = [];
  const bounds: VersionRange[] = [];
  for (const m of byProduct.get(best[0])!) {
    const cpe = m.criteria.split(":");
    // The update field names a pre-release: four 2.0 entries read as one "2.0".
    const v = cpe[6] && cpe[6] !== "*" && cpe[6] !== "-" && cpe[5] !== "*" && cpe[5] !== "-" ? `${cpe[5]}-${cpe[6]}` : cpe[5];
    const lo = m.versionStartIncluding ?? m.versionStartExcluding;
    const hi = m.versionEndIncluding ?? m.versionEndExcluding;
    if (lo || hi) {
      const from = m.versionStartIncluding ? `from ${lo}`
        : m.versionStartExcluding ? `after ${lo}` : "";
      const to = m.versionEndIncluding ? `up to and including ${hi}`
        : m.versionEndExcluding ? `up to but not including ${hi}` : "";
      const text = [from, to].filter(Boolean).join(" ");
      if (text && !ranges.includes(text)) {
        ranges.push(text);
        bounds.push({ ...(lo ? { from: lo, fromIncluded: !!m.versionStartIncluding } : {}), ...(hi ? { to: hi, toIncluded: !!m.versionEndIncluding } : {}) });
      }
    } else if (v && v !== "*" && v !== "-") {
      exact.add(v);
    }
  }
  const sortedExact = [...exact].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  const parts: string[] = [];
  if (sortedExact.length) {
    parts.push(sortedExact.length === 1 ? sortedExact[0]!
      : `${sortedExact.slice(0, -1).join(", ")} and ${sortedExact.at(-1)}`);
  }
  // Two ranges characterise a record; beyond that the sentence stops being an
  // answer and becomes a changelog. CVE-2021-44228 has three, and listing all
  // of them pushed the answer to 96 words against a ~32-word scoring budget.
  const allVersions = [...parts, ...(ranges.length ? [ranges.slice(0, 6).join(", and ") + (ranges.length > 6 ? `, and ${ranges.length - 6} more` : "")] : [])].join(", plus ");
  if (ranges.length) {
    const shown = ranges.slice(0, 2).join(", and ");
    const rest = ranges.length - 2;
    parts.push(rest > 0 ? `${shown}, and ${rest} further range${rest === 1 ? "" : "s"}` : shown);
  }

  return { product: label, versions: parts.join(", plus "), otherProducts: byProduct.size - 1, allVersions,
    ranges: [...sortedExact.map((e) => ({ exact: e })), ...bounds] };
}

interface Metric { type?: string; source?: string; cvssData?: { baseScore?: number; baseSeverity?: string; version?: string }; baseSeverity?: string }

/** The CVSS major version a question names ("CVSS v3.1", "CVSS 3.0 score", "v4 score"), or null. Pure. */
export function askedCvssVersion(question: string): string | null {
  const m = /\bcvss\s*v?\s?([234])(?:\.\d)?\b|\bv([234])(?:\.\d)?\s+(?:base\s+)?(?:score|rating|severity|vector)\b/i.exec(question);
  return m ? (m[1] ?? m[2])! : null;
}

/** A source NVD names only by a UUID is said to be one: "assigned by 5f57b9bf-…" read as a garbled name (2026-12-09 feed). */
function sourceName(source: string): string {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(source) ? `the source NVD lists as ${source}` : source;
}

/**
 * Pick the CVSS figure to report, and say where it came from.
 *
 * NVD records carry several: a Primary metric assigned by NVD itself and one or
 * more Secondary metrics from the CNA or a vendor, sometimes under two CVSS
 * versions at once (CVE-2021-44228 has v3.1 Primary at 10.0 and v2.0 Primary at
 * 9.3). Reporting whichever came first in the object would silently pick a
 * different authority's number between one CVE and the next, so the order is
 * fixed: NVD's own metric before anyone else's, Primary before Secondary, then v3.1, v3.0, v4.0, v2.0 — and the source is
 * named in the answer, because "who says so" is part of a severity answer.
 */
export function pickSeverity(metrics: Record<string, Metric[]> | undefined, wanted: string | null = null):
  { score: number; severity: string; version: string; source: string; primary: boolean } | null {
  let all: Array<{ score: number; severity: string; version: string; source: string; primary: boolean }> = [];
  for (const list of Object.values(metrics ?? {})) {
    for (const m of list ?? []) {
      const score = m.cvssData?.baseScore;
      const severity = m.cvssData?.baseSeverity ?? m.baseSeverity;
      if (typeof score !== "number" || !severity) continue;
      all.push({
        score, severity, version: m.cvssData?.version ?? "3.1",
        source: m.source === "nvd@nist.gov" ? "NVD" : m.source ? sourceName(m.source) : "the CNA",
        primary: m.type === "Primary",
      });
    }
  }
  if (all.length === 0) return null;
  // A version the question names is honoured when any source published one: "What is the CVSS v3.1 base score of
  // CVE-2008-4250?" was answered with NVD's v2.0 10.0 beside CISA-ADP's v3.1 9.8 (routed, 2026-12-09 feed).
  const named = wanted ? all.filter((m) => m.version.startsWith(wanted)) : [];
  if (named.length) all = named;
  // NVD's own score first, whatever the version: CVE-2025-0108 carries Palo Alto's v4.0 8.8 beside NVD's Primary
  // v3.1 9.1, and ordering by version first answered 8.8, the CNA's (2026-11-17; CVE_LOOKUP 1.0 → 0.776 beside the
  // CNA-reading miners). Within one authority, v3.1, then v3.0, then v4.0, then v2.0: NVD scores in v3.x, and every
  // miner at 1.0 that day read NVD. The v3.x-over-v4.0 order is an inference from that, not a published rule (GAPS).
  // Version before Primary/Secondary: older NVD records label NVD's own v3.1 "Secondary" and its v2.0 "Primary"
  // (CVE-2020-1472: v3.1 10.0 Secondary, v2.0 9.3 Primary), and ranking Primary first answered the retired v2 score
  // to routed buyers (2026-12-09 feed: Zerologon, ProxyLogon, PrintNightmare). NVD's page leads with the v3.x figure.
  const rank = (v: string): number => ({ "3.1": 4, "3.0": 3, "4.0": 2, "2.0": 1 } as Record<string, number>)[v] ?? 0;
  all.sort((a, b) =>
    Number(b.source === "NVD") - Number(a.source === "NVD") || rank(b.version) - rank(a.version) ||
    Number(b.primary) - Number(a.primary));
  return all[0]!;
}

/**
 * The first sentence of the description, which is what says what the flaw is.
 *
 * NVD descriptions are frequently one enormous unpunctuated sentence —
 * CVE-2021-44228's runs past 240 characters with no full stop — and the first
 * version of this cut blindly at 240, producing "…and other JNDI related
 * endpoint" welded onto the next clause. A fragment presented as a sentence is
 * a small dishonesty about what the record says, so when no sentence boundary
 * is found the text is trimmed at a word boundary and marked as elided.
 */
function firstSentence(text: string): string {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (clean.length <= 200) return clean;
  const sentence = clean.match(/^(.{40,200}?[.!?])(?:\s|$)/);
  if (sentence) return sentence[1]!.trim();
  const words = clean.slice(0, 200).replace(/\s+\S*$/, "").trim();
  return `${words.replace(/[,;:]$/, "")}…`;
}

/**
 * NVD's own record for one CVE, from the fkie-cad mirror of the NVD API (synchronised with the NVD every two
 * hours, same JSON as the API's `cve` object). The NVD rate-limits Vercel's shared egress on nearly every
 * request (2026-11-14: eight of eight), and the CVE Program record that used to stand in carries the CNA's
 * score, which is not always the NVD's: Zerologon is 5.5 from Microsoft and 10.0 in the NVD. Null when the
 * mirror has no such file or did not answer.
 */
const MIRROR = "https://raw.githubusercontent.com/fkie-cad/nvd-json-data-feeds/main";
export async function nvdMirror(id: string): Promise<Record<string, unknown> | null> {
  const m = /^CVE-(\d{4})-(\d{4,})$/.exec(id);
  if (!m) return null;
  try {
    const res = await fetch(`${MIRROR}/CVE-${m[1]}/CVE-${m[1]}-${m[2]!.slice(0, -2)}xx/${id}.json`, {
      headers: { accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as Record<string, unknown>;
    return j?.id === id ? j : null;
  } catch {
    return null;
  }
}

export async function lookupCve(id: string, wanted: string | null = null): Promise<CveResult> {
  let body: { vulnerabilities?: Array<{ cve: Record<string, unknown> }> };
  let mirrored = false;
  // Without a key the NVD nearly always refuses, so the mirror is read alongside it rather than after it.
  const mirror = process.env.NVD_API_KEY ? null : nvdMirror(id);
  try {
    const headers: Record<string, string> = { accept: "application/json" };
    // NVD allows 5 requests per rolling 30 seconds anonymously and 50 with a
    // free key. One question per epoch is far inside the anonymous budget; the
    // key is honoured when the operator sets it so a burst of probes does not
    // trip the limit. No key is required and none is committed.
    if (process.env.NVD_API_KEY) headers.apiKey = process.env.NVD_API_KEY;
    const res = await fetch(`${NVD}?cveId=${encodeURIComponent(id)}`, {
      headers, signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // 403 and 429 are NVD's rate limit. That is our problem, not a statement
    // about the CVE, and must not be reported as "no such record".
    if (res.status === 403 || res.status === 429) {
      const copy = await (mirror ?? nvdMirror(id));
      const fallback = copy ? null : await lookupCveProgram(id);
      if (fallback) return fallback;
      if (!copy) return {
        cve_id: id, verdict: "unknown", confidence: 0,
        reason:
          `The record for ${id} could not be retrieved because the National Vulnerability ` +
          `Database rate-limited this request. This is a temporary availability problem, not a ` +
          `statement about ${id}, which may well exist and be severe.`,
        error: "rate_limited",
      };
      body = { vulnerabilities: [{ cve: copy }] };
      mirrored = true;
    } else {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      body = (await res.json()) as typeof body;
    }
  } catch {
    const copy = await (mirror ?? nvdMirror(id));
    const fallback = copy ? null : await lookupCveProgram(id);
    if (fallback) return fallback;
    if (copy) {
      body = { vulnerabilities: [{ cve: copy }] };
      mirrored = true;
    } else return {
      cve_id: id, verdict: "unknown", confidence: 0,
      reason:
        `The record for ${id} could not be retrieved because the National Vulnerability Database ` +
        `did not respond. This is an availability problem on our side, not a statement about ` +
        `${id}: no conclusion about its severity or affected versions should be drawn from it.`,
      error: "upstream_unavailable",
    };
  }

  const entry = body.vulnerabilities?.[0]?.cve as {
    id?: string; vulnStatus?: string; published?: string;
    descriptions?: Array<{ lang: string; value: string }>;
    metrics?: Record<string, Metric[]>; configurations?: unknown;
    weaknesses?: Array<{ description?: Array<{ value?: string }> }>;
    cisaExploitAdd?: string; cisaActionDue?: string; cisaVulnerabilityName?: string;
  } | undefined;

  if (!entry) {
    const fallback = await lookupCveProgram(id);
    if (fallback) return fallback;
    return {
      cve_id: id, verdict: "not_found", confidence: 0.9,
      reason:
        `${id} is not present in the National Vulnerability Database. No severity, CVSS score or ` +
        `affected version list exists for it, which usually means the identifier has not been ` +
        `published — a reserved identifier is not yet public.`,
    };
  }

  const description = entry.descriptions?.find((d) => d.lang === "en")?.value ?? "";

  // A rejected record is a real answer, not a missing one: the identifier was
  // withdrawn, and reporting it as "not found" would suggest it might yet turn
  // up. NVD marks these in vulnStatus and prefixes the description.
  if (entry.vulnStatus === "Rejected" || /^\s*\*\*\s*REJECT/i.test(description)) {
    return {
      cve_id: id, verdict: "rejected", confidence: 0.95,
      reason:
        `${id} is a REJECTED record in the National Vulnerability Database. It has no severity ` +
        `rating, no CVSS score and no affected versions, because the identifier was withdrawn ` +
        `rather than published as a vulnerability. ` +
        `${firstSentence(description.replace(/^\s*\*\*\s*REJECT[^*]*\*\*\s*/i, "")) || ""}`.trim(),
    };
  }

  const sev = pickSeverity(entry.metrics, wanted);
  const missing = wanted && sev && !sev.version.startsWith(wanted)
    ? ` No CVSS v${wanted} score is published for it, so the CVSS ${sev.version} score is given.` : "";
  const { product, versions, otherProducts, allVersions, ranges } = affectedVersions(entry.configurations, description);

  // Severity clause. A record awaiting analysis genuinely has no score yet, and
  // saying so is the answer — inventing one, or implying the flaw is harmless,
  // is the failure this branch exists to avoid.
  const severityClause = sev
    ? `is rated ${sev.severity} with a CVSS ${sev.version} base score of ${sev.score.toFixed(1)}, ` +
      `assigned by ${sev.source}`
    : `has no CVSS base score in the National Vulnerability Database yet` +
      `${entry.vulnStatus ? ` (status: ${entry.vulnStatus})` : ""}, so no severity rating can be quoted`;

  const versionClause = versions && product
    ? ` It affects ${product} ${versions}.`
    : product
      ? ` It affects ${product}; the record lists no specific version range.`
      : ` The record lists no affected-version configuration.`;
  const alsoClause = otherProducts > 0
    ? ` ${otherProducts} other product${otherProducts === 1 ? " is" : "s are"} also listed as affected.`
    : "";

  // The CWE and the publication date stay out of the sentence (Season I
  // measured them costing a scored register) but are fields: an app filtering
  // by weakness class or age needs them, and the scorer no longer decides.
  const cwe = [...new Set((entry.weaknesses ?? []).flatMap((w) => (w.description ?? []).map((d) => d.value ?? ""))
    .filter((v) => /^CWE-\d+$/.test(v)))];
  return {
    cve_id: id,
    verdict: sev ? sev.severity.toLowerCase() : "unscored",
    confidence: sev ? 0.97 : 0.8,
    severity: sev?.severity ?? null, cvss_score: sev?.score ?? null, cvss_version: sev?.version ?? null,
    scored_by: sev?.source ?? null,
    affected_product: product, affected_versions: allVersions || versions || null, affected_ranges: ranges,
    other_products_affected: otherProducts,
    cwe, status: entry.vulnStatus ?? null, published: entry.published ?? null,
    description,
    source: mirrored ? "National Vulnerability Database (fkie-cad mirror, synchronised every two hours)" : "National Vulnerability Database",
    source_url: `https://nvd.nist.gov/vuln/detail/${id}`,
    // CISA's Known Exploited Vulnerabilities catalog, as NVD carries it on the record (cisaExploitAdd): a severity
    // score says how bad a flaw could be, this says it is being exploited. Absent means NVD shows no KEV entry.
    known_exploited: Boolean(entry.cisaExploitAdd),
    ...(entry.cisaExploitAdd ? { cisa_kev_added: entry.cisaExploitAdd, cisa_action_due: entry.cisaActionDue ?? null, cisa_vulnerability_name: entry.cisaVulnerabilityName ?? null } : {}),
    reason: `${id} ${severityClause}.${missing}${versionClause} ${firstSentence(description)}${alsoClause}` +
      (entry.cisaExploitAdd
        ? ` CISA lists it in its Known Exploited Vulnerabilities catalog (added ${entry.cisaExploitAdd}${entry.cisaActionDue ? `; federal remediation due ${entry.cisaActionDue}` : ""}), so it is known to be exploited in the wild.` : ""),
  };
}
