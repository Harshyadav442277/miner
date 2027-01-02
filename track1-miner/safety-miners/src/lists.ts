/** Who is behind an address: OFAC's listed wallets, mixers, reported scams, and well-known contracts. */
import bundled from "./bundled-lists.json" with { type: "json" };

interface Lists { built_at: string; ofac_published: string | null; ofac: Record<string, string[]> }
const INDEX = "https://raw.githubusercontent.com/Harshyadav442277/miner/sanctions-data/sanctions-index.json";
const DAY = 86_400_000;
let live: { at: number; lists: Lists } | null = null;
let loading: Promise<void> | null = null;

async function refresh(): Promise<void> {
  const r = await fetch(INDEX, { signal: AbortSignal.timeout(8_000) });
  if (!r.ok) return;
  const ix = (await r.json()) as { built_at: string; lists: Array<{ n: string; pub: string | null }>; s: string[]; p: Array<Array<unknown>> };
  const ofac: Record<string, string[]> = {};
  for (const row of ix.p) {
    if (!ix.lists[row[0] as number]?.n.startsWith("OFAC")) continue;
    for (const w of (row[9] || []) as string[]) {
      const address = w.split(" ")[1]?.toLowerCase() ?? "";
      if (/^0x[0-9a-f]{40}$/.test(address)) ofac[address] = [String(row[2]), ((row[5] || []) as number[]).map((i) => ix.s[i]).join(", "), String(row[1])];
    }
  }
  if (Object.keys(ofac).length >= 50) live = { at: Date.now(), lists: { built_at: ix.built_at, ofac_published: ix.lists.find((l) => l.n === "OFAC SDN")?.pub ?? null, ofac } };
}

/** The newest list this instance holds. A cold instance waits at most 2.5 s for today's copy, then uses the bundled one. */
export async function sanctionLists(): Promise<Lists> {
  if (!live || Date.now() - live.at > DAY) {
    loading ??= refresh().catch(() => undefined).finally(() => { loading = null; });
    await Promise.race([loading, new Promise((done) => setTimeout(done, 2_500))]);
  }
  return live?.lists ?? (bundled as unknown as Lists);
}

const reported = bundled.reported as unknown as Record<string, string[]>;
const sites = new Set(bundled.sites as string[]);
/** A scam report filed with MyEtherWallet's public list, with its comment and date. Pure. */
export const scamReport = (address: string): { comment: string; date: string } | null => {
  const r = reported[address.toLowerCase()];
  return r ? { comment: r[0] ?? "", date: r[1] ?? "" } : null;
};
export const siteReported = (host: string): boolean => sites.has(host) || sites.has(host.split(".").slice(-2).join("."));

const TORNADO = "Tornado Cash, a mixer";
const MIXERS: Record<string, string> = Object.fromEntries([
  "0x12D66f87A04A9E220743712cE6d9bB1B5616B8Fc", "0x47CE0C6eD5B0Ce3d3A51fdb1C52DC66a7c3c2936", "0x910Cbd523D972eb0a6f4cAe4618aD62622b39DbF",
  "0xA160cdAB225685dA1d56aa342Ad8841c3b53f291", "0xd90e2f925DA726b50C4Ed8D0Fb90Ad053324F31b", "0x722122dF12D4e14e13Ac3b6895a86e84145b6967",
].map((x) => [x.toLowerCase(), TORNADO]));
export const mixer = (address: string): string | null => MIXERS[address.toLowerCase()] ?? null;

/** Contracts at the same address on every network read here, unless a network is named. tools/verify-known.mjs checks each has code. */
const KNOWN: Array<[string, string, string?]> = [
  ["0x000000000022D473030F116dDEE9F6B43aC78BA3", "Permit2 (Uniswap)"],
  ["0x66a9893cC07D91D95644AEDD05D03f95e1dBA8Af", "Uniswap Universal Router", "ethereum"], ["0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD", "Uniswap Universal Router (earlier version)"],
  ["0xE592427A0AEce92De3Edee1F18E0157C05861564", "Uniswap v3 SwapRouter"], ["0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45", "Uniswap SwapRouter02"],
  ["0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D", "Uniswap v2 Router", "ethereum"], ["0x1111111254EEB25477B68fb85Ed929f73A960582", "1inch v5 Router"],
  ["0x111111125421cA6dc452d289314280a0f8842A65", "1inch v6 Router"], ["0xDef1C0ded9bec7F1a1670819833240f027b25EfF", "0x Exchange Proxy"],
  ["0x00000000000000ADc04C56Bf30aC9d3c0aAF14dC", "Seaport 1.5 (OpenSea)"], ["0x0000000000000068F116a894984e2DB1123eB395", "Seaport 1.6 (OpenSea)"],
  ["0x1E0049783F008A0085193E00003D00cd54003c71", "OpenSea conduit"], ["0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2", "Aave v3 Pool", "ethereum"],
  ["0xA238Dd80C259a72e81d7e4664a9801593F98d1c5", "Aave v3 Pool", "base"], ["0x794a61358D6845594F94dc1DB02A252b5b4814aD", "Aave v3 Pool", "arbitrum"],
  ["0xC92E8bdf79f0507f65a392b0ab4667716BFE0110", "CoW Protocol vault relayer"], ["0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE", "LI.FI"],
  ["0xcA11bde05977b3631167028862bE2a173976CA11", "Multicall3"],
];
export const KNOWN_CONTRACTS = KNOWN;
export const knownContract = (address: string, chain: string): string | null =>
  KNOWN.find(([x, , only]) => x.toLowerCase() === address.toLowerCase() && (!only || only === chain))?.[1] ?? null;

/** The real sites drainers copy most often. */
const REAL_SITES = ["uniswap.org", "opensea.io", "aave.com", "metamask.io", "1inch.io", "curve.fi", "lido.fi", "etherscan.io", "pancakeswap.finance", "blur.io", "compound.finance", "sushi.com",
  "safe.global", "ens.domains", "zora.co", "coinbase.com", "binance.com", "walletconnect.com", "makerdao.com", "sky.money", "ethena.fi", "pendle.finance", "morpho.org", "jumper.exchange",
  "across.to", "stargate.finance", "layerzero.network", "arbitrum.io", "optimism.io", "base.org", "polygon.technology", "eigenlayer.xyz", "rainbow.me", "revoke.cash", "cow.fi", "galxe.com"];

/** The host a browser would open, read by the same rules a browser uses; null when it is not a web address. `hidden`: a name before an @ pretends to be the host. */
export function siteOf(origin: string): { host: string; hidden: boolean } | null {
  const s = origin.trim().slice(0, 2_000);
  if (!s || /\s/.test(s)) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`);
    return { host: u.hostname.toLowerCase().replace(/^www\./, "").replace(/\.$/, ""), hidden: !!(u.username || u.password) };
  } catch { return null; }
}
export const hostOf = (origin: string): string => siteOf(origin)?.host ?? "";

function distance(x: string, y: string): number {
  let row = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++) {
    const next = [i];
    for (let j = 1; j <= y.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (x[i - 1] === y[j - 1] ? 0 : 1));
    row = next;
  }
  return row[y.length]!;
}

/** What a site's name says about it: one of the real sites, a near copy of one, a reported site, or simply unknown. Pure. */
export function judgeSite(origin: string): { host: string; verdict: "real" | "copy" | "reported" | "hidden" | "unknown"; of?: string } | null {
  if (!origin.trim()) return null;
  const site = siteOf(origin), host = site?.host ?? "";
  if (!site) return { host: origin.trim().slice(0, 60), verdict: /xn--|@/i.test(origin) ? "copy" : "unknown" };
  if (site.hidden) return { host, verdict: "hidden" };
  if (!/^[^\s.]+(?:\.[^\s.]+)+$/.test(host)) return null;
  const real = REAL_SITES.find((d) => host === d || host.endsWith(`.${d}`));
  if (real) return { host, verdict: "real", of: real };
  if (siteReported(host)) return { host, verdict: "reported" };
  const parts = host.split("."), base = parts.slice(-2).join(".");
  const plain = base.replace(/0/g, "o").replace(/[1l|]/g, "i").replace(/3/g, "e").replace(/5/g, "s").replace(/rn/g, "m").replace(/vv/g, "w");
  for (const d of REAL_SITES) {
    const brand = d.split(".")[0]!, shown = d.replace(/[1l]/g, "i");
    const near = distance(base, d) <= 1 || (d.length >= 10 && distance(base, d) === 2) || plain === shown;
    // "uniswap-claim.com", "app.uniswap.org.claim.xyz": the brand's whole name in a site that is not the brand's.
    const inside = brand.length >= 5 && parts.slice(0, -1).some((p) => p.split("-").includes(brand));
    if (near || inside) return { host, verdict: "copy", of: d };
  }
  return { host, verdict: host.includes("xn--") || /[^\x00-\x7f]/.test(host) ? "copy" : "unknown" };
}
