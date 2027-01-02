/**
 * SECURITY_REVIEW targets that are a pointer and not the thing itself: an advisory id or its page, a repository, a deployed contract.
 * 23 of 43 requests with a target came back with vulnerability_count null (31 December to 2 January): an advisory link was refused as
 * a repository, a repository was never read, and a contract address went to a model that saw only the address.
 */
import { auditTarget, auditToken } from "./token-audit";
import type { SecurityFinding } from "./securityreview";

const UA = "livecert-miner/1.0 (+https://miner-wine.vercel.app)";

/** The advisory a target names as a whole, by id or by its page on GitHub, OSV or NVD; null when it says anything more. Pure. */
export function advisoryId(target: string): string | null {
  const t = String(target ?? "").trim();
  const m = /^(?:(?:https?:\/\/)?(?:www\.)?(?:github\.com\/(?:[\w.-]+\/[\w.-]+\/security\/)?advisories|osv\.dev\/vulnerability|nvd\.nist\.gov\/vuln\/detail|(?:www\.)?cve\.org\/CVERecord\?id=)\/?)?(GHSA(?:-[0-9a-z]{4}){3}|CVE-\d{4}-\d{4,7}|PYSEC-\d{4}-\d+|RUSTSEC-\d{4}-\d{4}|GO-\d{4}-\d{4,})\/?$/i.exec(t);
  const id = m?.[1];
  return !id ? null : /^GHSA/i.test(id) ? `GHSA${id.slice(4).toLowerCase()}` : id.toUpperCase();
}

/** The owner and name of a GitHub repository link, or null. Pure. */
export function githubRepo(target: string): { owner: string; repo: string } | null {
  const m = /^\s*(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#][^\s]*)?\s*$/i.exec(String(target ?? ""));
  return m && !/^(?:advisories|orgs|topics|features|sponsors|marketplace)$/i.test(m[1]!) ? { owner: m[1]!, repo: m[2]! } : null;
}

/** The npm or PyPI package a repository publishes under its own name, the one with most releases when both registries have it. Pure. */
export function ownPackage(repo: string, versions: Array<{ versionKey?: { system?: string; name?: string } }>): { ecosystem: "npm" | "PyPI"; name: string } | null {
  const count = new Map<string, number>();
  for (const { versionKey: k } of versions) {
    if (!k?.name || !/^(?:NPM|PYPI)$/.test(k.system ?? "")) continue;
    if (k.name.toLowerCase().replace(/^@[\w.-]+\//, "").replace(/[._-]/g, "-") !== repo.toLowerCase().replace(/[._-]/g, "-")) continue;
    count.set(`${k.system} ${k.name}`, (count.get(`${k.system} ${k.name}`) ?? 0) + 1);
  }
  const best = [...count].sort((a, b) => b[1] - a[1])[0]?.[0].split(" ");
  return best ? { ecosystem: best[0] === "NPM" ? "npm" : "PyPI", name: best[1]! } : null;
}

export async function packageOfRepo(owner: string, repo: string): Promise<{ ecosystem: "npm" | "PyPI"; name: string } | null> {
  try {
    const r = await fetch(`https://api.deps.dev/v3/projects/${encodeURIComponent(`github.com/${owner}/${repo}`.toLowerCase())}:packageversions`,
      { headers: { accept: "application/json", "user-agent": UA }, signal: AbortSignal.timeout(4_000) });
    if (!r.ok) return null;
    return ownPackage(repo, ((await r.json()) as { versions?: [] }).versions ?? []);
  } catch {
    return null;
  }
}

export interface ContractReading { findings: SecurityFinding[]; summary: string; source: string }

/**
 * A deployed contract's owner powers, read from its verified source. None of them is a flaw by itself, so each is at most medium: a
 * regulated stablecoin has a blacklist and a proxy by design. Null when the target names no address.
 */
export async function contractPowers(target: string): Promise<ContractReading | { error: string; reason: string } | null> {
  const at = auditTarget(target);
  if (!at) return null;
  const a = (await auditToken(at)) as { error?: string; reason?: string; answer?: string; source?: string | null; findings?: Array<{ severity: string; title: string }> };
  if (a.error) return { error: a.error, reason: String(a.reason ?? "") };
  const id = (t: string): string => (/selfdestruct/.test(t) ? "SWC-106" : /proxy/i.test(t) ? "upgradeable-code" : /mint/i.test(t) ? "owner-minting" : /fee|tax/i.test(t) ? "transfer-fee" : "owner-transfer-controls");
  const findings = (a.findings ?? []).map((f): SecurityFinding => ({ id: id(f.title), severity: /selfdestruct/.test(f.title) ? "high" : f.severity === "Low" ? "low" : "medium", title: f.title, where: at.address }));
  return { findings, source: String(a.source ?? "Sourcify"), summary: String(a.answer ?? "").replace(/^(?:High|Medium|Low) risk: /, "") };
}
