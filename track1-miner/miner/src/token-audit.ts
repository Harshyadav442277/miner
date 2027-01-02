/**
 * SMART_CONTRACT_AUDIT asked about an address: "Security audit of token contract 0x… on bsc: honeypot, taxes, mintable,
 * proxy, owner." was refused because addresses were not fetched (production, 2026-12-28). The verified source is read
 * from Sourcify and the owner and proxy slot from the chain, and each of the five things asked is answered from them.
 * These are text checks on the source, not a review of its logic, and no trade is simulated.
 */

/** The shape genai.ts serves, declared here so that reading a contract brings no model code with it. */
export interface TokenAudit { verdict?: string; confidence: number; reason: string; error?: string; [k: string]: unknown }

const UA = "livecert-miner/1.0 (+https://miner-wine.vercel.app)";
const CHAINS: Record<string, { id: number; rpc: string }> = {
  bsc: { id: 56, rpc: "https://bsc-rpc.publicnode.com" }, ethereum: { id: 1, rpc: "https://ethereum-rpc.publicnode.com" },
  base: { id: 8453, rpc: "https://base-rpc.publicnode.com" }, arbitrum: { id: 42161, rpc: "https://arbitrum-one-rpc.publicnode.com" },
  optimism: { id: 10, rpc: "https://optimism-rpc.publicnode.com" }, polygon: { id: 137, rpc: "https://polygon-bor-rpc.publicnode.com" },
};
const IMPLEMENTATION = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const SOURCE = "Sourcify verified source and on-chain reads; fixed text checks, no language model";

/** The address and chain of a request that names a contract instead of sending its source. Pure. */
export function auditTarget(text: string): { address: string; chain: string } | null {
  const s = String(text ?? "");
  const address = /(?<![0-9a-zA-Z])0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/.exec(s)?.[0];
  if (!address || /\b(?:pragma|solidity|function|mapping|modifier)\b/i.test(s)) return null;
  const chain = /\b(?:bsc|bnb|binance)\b/i.test(s) ? "bsc" : /\barbitrum\b/i.test(s) ? "arbitrum" : /\boptimism\b/i.test(s) ? "optimism"
    : /\bpolygon\b/i.test(s) ? "polygon" : /\bon\s+base\b|\bbase\s+(?:chain|mainnet|network)\b/i.test(s) ? "base" : "ethereum";
  return { address, chain };
}

export interface SourceFacts { mint: boolean; fees: boolean; switches: string[]; selfdestruct: boolean }

/** What the source text declares, comments removed. Pure. */
export function sourceFacts(source: string): SourceFacts {
  const s = source.replace(/\/\*[^]*?\*\/|\/\/[^\n]*/g, " ");
  const switches = [
    /\b\w*black_?list\w*\b|\b_?isBot\w*\b|\b_bots\b/i.test(s) && "a blacklist",
    /\bfunction\s+_?pause\w*\s*\(|\bwhenNotPaused\b/.test(s) && "a pause",
    /\btrading(?:Enabled|Open|Active)\b|\bopenTrading\b|\benableTrading\b/i.test(s) && "a trading switch",
    /\bmaxTx\w*\b|\bmaxWallet\w*\b/i.test(s) && "a size limit",
  ].filter((x): x is string => typeof x === "string");
  return {
    mint: /\bfunction\s+\w*mint\w*\s*\([^)]*\)[^{;]*\b(?:external|public)\b/i.test(s),
    fees: /\bfunction\s+(?:set|update)\w*(?:fee|tax)\w*\s*\(|\b(?:buy|sell|transfer|liquidity|marketing)_?(?:fee|tax)\w*\b|\b_?taxFee\b/i.test(s),
    switches,
    selfdestruct: /\bselfdestruct\s*\(/.test(s),
  };
}

async function rpc(url: string, method: string, params: unknown[]): Promise<string | null> {
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "user-agent": UA }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(3_000) });
    const j = (await r.json()) as { result?: unknown };
    return typeof j.result === "string" ? j.result : null;
  } catch {
    return null;
  }
}

async function verifiedSource(id: number, address: string): Promise<{ name: string; source: string } | "unverified" | "unavailable"> {
  try {
    const r = await fetch(`https://sourcify.dev/server/v2/contract/${id}/${address}?fields=sources,compilation`, { headers: { accept: "application/json", "user-agent": UA }, signal: AbortSignal.timeout(5_000) });
    if (r.status === 404) return "unverified";
    if (!r.ok) return "unavailable";
    const j = (await r.json()) as { sources?: Record<string, { content?: string }>; compilation?: { name?: string } };
    const source = Object.values(j.sources ?? {}).map((x) => x.content ?? "").join("\n");
    return source ? { name: j.compilation?.name ?? "contract", source } : "unverified";
  } catch {
    return "unavailable";
  }
}

export async function auditToken({ address, chain }: { address: string; chain: string }): Promise<TokenAudit> {
  const net = CHAINS[chain]!;
  const none = { findings: [], summary: null, finding_count: null, source: SOURCE };
  const call = (data: string): Promise<string | null> => rpc(net.rpc, "eth_call", [{ to: address, data }, "latest"]);
  const [code, ownerA, ownerB, slot] = await Promise.all([verifiedSource(net.id, address), call("0x8da5cb5b"), call("0x893d20e8"), rpc(net.rpc, "eth_getStorageAt", [address, IMPLEMENTATION, "latest"])]);
  if (typeof code === "string") {
    const why = code === "unverified" ? `Sourcify holds no verified source for ${address} on ${chain}` : "Sourcify did not answer";
    return { ...none, verdict: "unknown", confidence: 0, error: code === "unverified" ? "source_not_verified" : "upstream_unavailable",
      reason: `${why}, so the code was not audited and nothing about it is claimed. Send the Solidity source as the contract parameter.` };
  }
  const word = [ownerA, ownerB].find((w) => typeof w === "string" && /^0x0{24}[0-9a-f]{40}$/i.test(w));
  const owner = word ? `0x${word.slice(26)}` : null;
  const renounced = owner !== null && /^0x0{36}(?:0000|dead)$/i.test(owner);
  const proxy = (typeof slot === "string" && /[1-9a-f]/i.test(slot.slice(2))) || /proxy/i.test(code.name);
  const f = sourceFacts(code.source);
  const live = !renounced;
  const findings = [
    f.switches.length && { severity: live ? "High" : "Low", title: `The source declares ${f.switches.join(", ")}.` },
    f.fees && { severity: live ? "High" : "Low", title: "The source declares a transfer fee or tax." },
    f.selfdestruct && { severity: "High", title: "The source can call selfdestruct." },
    f.mint && { severity: live ? "Medium" : "Low", title: "New tokens can be minted." },
    proxy && { severity: "Medium", title: "It is a proxy: the code behind it can be replaced." },
  ].filter((x): x is { severity: string; title: string } => Boolean(x));
  const verdict = findings.some((x) => x.severity === "High") ? "High" : findings.some((x) => x.severity === "Medium") ? "Medium" : "Low";
  const answer = `${verdict} risk: ${code.name} on ${chain}. Honeypot switches: ${f.switches.length ? f.switches.join(", ") : "none found in the source"} (no sale was simulated). ` +
    `Taxes: ${f.fees ? "a fee or tax is declared" : "none declared"}. Mintable: ${f.mint ? "yes" : "no public mint function"}. Proxy: ${proxy ? "yes" : "no"}. ` +
    `Owner: ${owner === null ? "no owner() answer" : renounced ? "renounced" : owner}.`;
  return { answer, verdict, summary: answer, findings, finding_count: findings.length, confidence: 0.75, source: SOURCE,
    reason: `${answer} Read from the source verified on Sourcify and from the chain; these are fixed text checks, not a review of the logic.` } as TokenAudit;
}
