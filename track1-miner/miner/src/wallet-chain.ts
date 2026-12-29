/**
 * Which network a balance question asks about, and whether it is one this service reads.
 *
 * A network that is not read is refused before anything is fetched. Until 2026-12-29 `chain=fantom` opened with the address's
 * Ethereum balance and said only at the end that Fantom had not been read: a figure from another network, first.
 */
import { chainIdIn, chainNumbersIn } from "./chains";
import { isUnset } from "./unset-value";

/** The spellings of each network read, after "mainnet", "network" and "chain" are taken off the end. */
const NAMES: Record<string, readonly string[]> = {
  ethereum: ["ethereum", "eth", "ether", "mainnet", "1", "0x1"],
  base: ["base", "8453", "0x2105"],
  arbitrum: ["arbitrum", "arbitrum one", "arb", "42161", "0xa4b1"],
  optimism: ["optimism", "op", "10", "0xa"],
  polygon: ["polygon", "polygon pos", "matic", "pol", "137", "0x89"],
  bsc: ["bsc", "bnb", "bnb smart", "binance", "binance smart", "56", "0x38"],
};
export const NETWORKS_READ = "Ethereum, Base, Arbitrum, Optimism, Polygon and BNB Chain";

/** The network a `chain` parameter names, or null when it is not one this service reads. Pure. */
export function servedChain(name: string): string | null {
  // "Polygon (MATIC)", "BNB Smart Chain (BSC)": one network written twice.
  const twice = name.trim().match(/^([^()]+)\(([^()]+)\)$/);
  if (twice) {
    const [a, b] = [servedChain(twice[1]!), servedChain(twice[2]!)];
    if (a && a === b) return a;
  }
  let n = name.toLowerCase().replace(/[-_()\s]+/g, " ").trim().replace(/^(?:the |eip155:|chain ?id ?[:=]? ?)/, "");
  while (/ (?:mainnet|network|chain|blockchain|l1|l2)$/.test(n)) n = n.slice(0, n.lastIndexOf(" "));
  return Object.keys(NAMES).find((chain) => NAMES[chain]!.includes(n)) ?? null;
}

/** Networks whose names hold the name of one that is read ("Base Sepolia", "Arbitrum Nova"): never read as that one. */
const NOT_THE_SAME: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bbase[-\s]+(?:sepolia|goerli|testnet)\b/i, "Base testnet"],
  [/\b(?:bsc|bnb|binance)(?:[-\s]+(?:smart[-\s]+)?chain)?[-\s]+testnet\b/i, "BNB testnet"],
  [/\b(?:arbitrum|arb)[-\s]+(?:sepolia|goerli|testnet)\b/i, "Arbitrum testnet"],
  [/\b(?:optimism|op)[-\s]+(?:sepolia|goerli|testnet)\b/i, "Optimism testnet"],
  [/\b(?:amoy|mumbai|polygon[-\s]+testnet)\b/i, "Polygon testnet"],
  [/\b(?:sepolia|goerli|holesky|hoodi|ropsten|rinkeby|ethereum[-\s]+testnet)\b/i, "the Ethereum test networks"],
  [/\barbitrum[-\s]+nova\b/i, "Arbitrum Nova"],
  [/\bpolygon[-\s]+zkevm\b/i, "Polygon zkEVM"],
  [/\bethereum[-\s]+classic\b/i, "Ethereum Classic"],
  [/\bopbnb\b/i, "opBNB"],
];
/** Networks not read. A ticker after "in" or "to" is a currency to state the balance in, not a network. */
const OTHERS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bavalanche\b|(?<!\b(?:in|to)\s)\bavax\b/i, "Avalanche"],
  [/\bsolana\b|(?<!\b(?:in|to)\s)\bsol\b/i, "Solana"],
  [/(?<!\bwrapped\s)\bbitcoin\b|(?<!\b(?:in|to)\s)\bbtc\b/i, "Bitcoin"],
  [/\bfantom\b|(?<!\b(?:in|to)\s)\bftm\b/i, "Fantom"],
  [/\bgnosis\b(?!\s+safe\b)/i, "Gnosis"],
  [/\bcelo\b/i, "Celo"], [/\blinea\b/i, "Linea"], [/\bscroll\b/i, "Scroll"], [/\bzksync\b/i, "zkSync"], [/\bblast\b/i, "Blast"],
  [/\bmantle\b/i, "Mantle"], [/\bcronos\b/i, "Cronos"], [/\bmoonbeam\b/i, "Moonbeam"], [/\bunichain\b/i, "Unichain"], [/\bberachain\b/i, "Berachain"],
];
const label = (text: string, list: ReadonlyArray<readonly [RegExp, string]>): string | null => list.find(([re]) => re.test(text))?.[1] ?? null;

const ON_SERVED = /\bon\s+(?:the\s+)?(?:ethereum|eth|mainnet|base|arbitrum|optimism|polygon|matic|bsc|bnb|binance)\b/i;
/** "on Zora network", "on the Sonic chain": a network named as one, whether or not it is listed above. */
const ON_NAMED = /\b[Oo]n\s+(?:the\s+)?((?:[A-Z][\w.]*\s+){0,2}[A-Z][\w.]*)\s+(?:[Cc]hain|[Nn]etwork|[Mm]ainnet)\b/;

/**
 * What the request asks about that is not read: `refuse` when there is no network left to answer for, `also` when the question
 * asks for one that is read as well. A `chain` parameter decides alone; a placeholder in it ("unknown") counts as absent. Pure.
 */
export function unreadChain(question: string, param = ""): { refuse?: string; also?: string } {
  if (!isUnset(param)) {
    return servedChain(param) ? {} : { refuse: label(param, NOT_THE_SAME) ?? label(param, OTHERS) ?? param.trim().slice(0, 40) };
  }
  // "sol.eth" is a wallet's name, not a network.
  const s = String(question ?? "").replace(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.eth\b/gi, " ");
  const variant = label(s, NOT_THE_SAME);
  if (variant) return { refuse: variant };
  const ids = chainNumbersIn(s);
  if (ids.length && !ids.some((id) => servedChain(id))) return { refuse: `chain id ${ids[0]}` };
  const other = label(s, OTHERS);
  if (other) return ON_SERVED.test(s) || ids.length ? { also: other } : { refuse: other };
  const named = s.match(ON_NAMED)?.[1];
  // A served name anywhere in it ("Coinbase Base") leaves the choice to walletChain.
  if (named && !ids.length && !servedChain(named) && !named.split(/\s+/).some((w) => servedChain(w)) && !/^(?:EVM|L[12]|This|That|Same|Main)$/.test(named)) return { refuse: named };
  return {};
}

/** The network to read, once `unreadChain` has refused the others. Ethereum when none is named. Pure. */
export function walletChain(text: string, param = ""): string {
  // The parameter decides alone when present; prose must not override it. An unread name stays itself, never Ethereum.
  if (!isUnset(param)) return servedChain(param) ?? param.trim().toLowerCase();
  const s = String(text ?? "").toLowerCase();
  const byId = chainIdIn(s);
  if (byId && NAMES[byId]) return byId;
  if (/\bbase\b(?![\s-]+(?:gas\s+)?fee)/.test(s)) return "base";
  if (/\barbitrum\b|\barb\b/.test(s)) return "arbitrum";
  if (/\boptimism\b|\bop mainnet\b/.test(s)) return "optimism";
  if (/\bpolygon\b|\bmatic\b/.test(s)) return "polygon";
  if (/\bbsc\b|\bbnb\b|\bbinance\b/.test(s)) return "bsc";
  return "ethereum";
}
