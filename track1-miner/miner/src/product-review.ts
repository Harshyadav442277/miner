/**
 * Known vulnerabilities of a released product that no package registry holds: "OpenSSL 1.0.1f", "xz-utils 5.6.0". OSV has no
 * record for these names, so a language model reviewed them from memory and answered CWE classes for Heartbleed's release
 * (production, 2026-12-26). NIST's NVD lists the CVEs whose configurations name the exact version; its search is keyless and
 * takes five requests in thirty seconds, so at most four are made.
 */
import type { SecurityFinding } from "./securityreview";

const NVD = "https://services.nvd.nist.gov/rest/json/cves/2.0";
const TIMEOUT_MS = Number(process.env.SECURITY_REVIEW_TIMEOUT_MS ?? 5_000);

/** How people write a product, and its vendor and product in NVD's dictionary. A name NVD does not know finds nothing and is not judged. */
const PRODUCTS: Array<[RegExp, string, string]> = [
  [/\bopenssl\b/i, "OpenSSL", "openssl:openssl"], [/\bxz(?:[- ]?utils)?\b/i, "XZ Utils", "tukaani:xz"], [/\blog4j2?\b/i, "Apache Log4j", "apache:log4j"], [/\bnginx\b/i, "nginx", "f5:nginx"],
  [/\b(?:apache\s+(?:http\s+server|httpd)|httpd)\b/i, "Apache HTTP Server", "apache:http_server"], [/\btomcat\b/i, "Apache Tomcat", "apache:tomcat"], [/\bstruts\b/i, "Apache Struts", "apache:struts"],
  [/\bspring[- ](?:framework|core)\b/i, "Spring Framework", "vmware:spring_framework"], [/\bcurl\b/i, "curl", "haxx:curl"], [/\bwordpress\b/i, "WordPress", "wordpress:wordpress"],
  [/\bdrupal\b/i, "Drupal", "drupal:drupal"], [/\bjenkins\b/i, "Jenkins", "jenkins:jenkins"], [/\bgrafana\b/i, "Grafana", "grafana:grafana"], [/\bsudo\b/i, "sudo", "sudo_project:sudo"],
  [/\bredis\b/i, "Redis", "redis:redis"], [/\bsamba\b/i, "Samba", "samba:samba"],
];

export interface Product { name: string; cpe: string; version: string }

/** The products a target names with their versions, at most two. Pure. */
export function productsIn(target: string): Product[] {
  const text = target.slice(0, 4_000);
  return PRODUCTS.flatMap(([re, name, cpe]) => {
    const m = new RegExp(`${re.source}(?:\\s+(?:library|server|version|v))?[\\s:@-]+v?(\\d+(?:\\.\\d+){1,3}[a-z]?)(?![\\w.]*\\d)`, "i").exec(text);
    return m ? [{ name, cpe, version: m[1]!.toLowerCase() }] : [];
  }).slice(0, 2);
}

interface NvdCve { id: string; vulnStatus?: string; cisaExploitAdd?: string; descriptions?: Array<{ lang: string; value: string }>; metrics?: Record<string, Array<{ type?: string; cvssData?: { baseScore?: number } }>> }
interface Page { totalResults?: number; vulnerabilities?: Array<{ cve: NvdCve }> }

async function page(p: Product, more: string): Promise<Page> {
  const r = await fetch(`${NVD}?cpeName=${encodeURIComponent(`cpe:2.3:a:${p.cpe}:${p.version}:*:*:*:*:*:*:*`)}&isVulnerable${more}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as Page;
}

const score = (c: NvdCve): number | null => {
  const all = Object.entries(c.metrics ?? {}).filter(([k]) => /^cvssMetricV[34]/.test(k)).flatMap(([, v]) => v);
  return (all.find((m) => m.type === "Primary") ?? all[0])?.cvssData?.baseScore ?? null;
};

export interface ProductReview { findings: SecurityFinding[]; total: number; exploited: string[]; labels: string[] }

/** Null when NVD lists nothing for the exact version, which does not show that it is safe. Throws when NVD does not answer. */
export async function reviewProducts(products: Product[]): Promise<ProductReview | null> {
  const each = await Promise.all(products.map(async (p) => {
    const [all, critical, kev] = await Promise.all([page(p, "&resultsPerPage=1"), page(p, "&cvssV3Severity=CRITICAL&resultsPerPage=10"), products.length === 1 ? page(p, "&hasKev&resultsPerPage=10") : null]);
    return { p, total: all.totalResults ?? 0, cves: [...(kev?.vulnerabilities ?? []), ...(critical.vulnerabilities ?? []), ...(all.vulnerabilities ?? [])].map((v) => v.cve) };
  }));
  const total = each.reduce((n, x) => n + x.total, 0);
  if (!total) return null;
  const exploited: string[] = [];
  const findings = each.flatMap(({ p, cves }) => [...new Map(cves.map((c) => [c.id, c])).values()].filter((c) => c.vulnStatus !== "Rejected").map((c): SecurityFinding & { rank: number } => {
    const s = score(c);
    if (c.cisaExploitAdd) exploited.push(c.id);
    const text = (c.descriptions?.find((d) => d.lang === "en")?.value ?? "").replace(/^Issue summary:\s*/i, "").replace(/\s+/g, " ").trim();
    const title = text.length > 180 ? `${text.slice(0, 177).replace(/\s+\S*$/, "")}…` : text;
    return { id: c.id, severity: s === null ? "unknown" : s >= 9 ? "critical" : s >= 7 ? "high" : s >= 4 ? "medium" : "low", title, where: `${p.name} ${p.version}`, fix: null, rank: (c.cisaExploitAdd ? 20 : 0) + (s ?? 0) };
  })).sort((a, b) => b.rank - a.rank).slice(0, 10).map(({ rank: _r, ...f }) => f);
  return { findings, total, exploited, labels: each.filter((x) => x.total).map((x) => `${x.p.name} ${x.p.version}`) };
}
