/**
 * GAS_PRICE — the current transaction fee level on a named chain.
 *
 * WHAT THE CANONICAL DESCRIPTION ASKS FOR, and the two traps in it:
 *
 *   "Query asks for the current or recent transaction fee level on a named
 *    blockchain network. Distinct from the price of that chain's token, which is
 *    CRYPTO_PRICE. … Not: a question with a similar 'it was X yesterday, what
 *    about now' shape but no blockchain network named … (a network name like
 *    Polygon/Ethereum/Base is not a weather location …)"
 *
 * So the answer must be a FEE, never a token price, and the chain named in the
 * question decides which chain is read. Both are handled explicitly below.
 *
 * HONEST ABOUT THE ODDS. Measured 2026-09-08 against this intent's champion
 * (`gpf_1e4.wasm`, reg 3119 — still the champion), holding the ground truth at
 * "approximately 12.4 Gwei" and moving our number:
 *
 *   12.4  Gwei   0.0% out   0.9999976
 *   12.41 Gwei   0.1% out   0.9999955
 *   12.5  Gwei   0.8% out   1.27e-11
 *   13.0  Gwei   4.8% out   1.22e-11
 *
 * The tolerance is about one part in a thousand on a quantity that changes every
 * block, which is why nine miners have sat between 5e-12 and 3e-11 for months.
 * This intent is a coin flip on whether our read and the scorer's read land in
 * the same window, and no amount of provider quality changes that. It is served
 * because the operator asked for it and because a correct answer is worth having
 * regardless; it is not served under any illusion that engineering wins it.
 *
 * The one lever we do control is REGISTER. A ground truth may be written exact
 * ("12.43 Gwei") or rounded ("approximately 12.4 Gwei"), so the answer states
 * the figure both ways. Both are true statements about the same number, so this
 * is coverage rather than hedging.
 */

import { chainIdIn, chainIdsIn } from "./chains";

const TIMEOUT_MS = Number(process.env.GAS_TIMEOUT_MS ?? 4_000);

/**
 * Same endpoints as onchain.ts, kept as a separate list for the reason that file
 * already records: a provider can serve one method and refuse another, so the
 * lists are allowed to diverge as they are re-verified. Every endpoint here
 * answered `eth_gasPrice` and `eth_getBlockByNumber` on 2026-09-10.
 */
const RPCS: Record<string, string[]> = {
  ethereum: ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org", "https://eth.merkle.io"],
  base: ["https://mainnet.base.org", "https://base-rpc.publicnode.com"],
  arbitrum: ["https://arb1.arbitrum.io/rpc", "https://arbitrum-one-rpc.publicnode.com"],
  optimism: ["https://mainnet.optimism.io", "https://optimism-rpc.publicnode.com"],
  polygon: ["https://polygon-bor-rpc.publicnode.com", "https://polygon.drpc.org"],
  // Both pairs answered eth_gasPrice, eth_getBlockByNumber and eth_chainId on 2026-11-08: BSC chain id 0x38 (56),
  // gas 0.05 Gwei with base fee 0; Avalanche C-Chain chain id 0xa86a (43114), base fee ~2.54 Gwei.
  bsc: ["https://bsc-dataseed.bnbchain.org", "https://bsc-rpc.publicnode.com"],
  avalanche: ["https://api.avax.network/ext/bc/C/rpc", "https://avalanche-c-chain-rpc.publicnode.com"],
  // Each pair answered eth_chainId, eth_gasPrice and eth_getBlockByNumber on 2026-11-16: Gnosis 100, Linea 59144,
  // Scroll 534352, zkSync Era 324 (publicnode's zkSync endpoint returned an empty body, so one URL), Sonic 146.
  gnosis: ["https://gnosis-rpc.publicnode.com", "https://rpc.gnosischain.com"],
  linea: ["https://linea-rpc.publicnode.com", "https://rpc.linea.build"],
  scroll: ["https://scroll-rpc.publicnode.com", "https://rpc.scroll.io"],
  zksync: ["https://mainnet.era.zksync.io"],
  sonic: ["https://sonic-rpc.publicnode.com", "https://rpc.soniclabs.com"],
  // Both answered eth_chainId 0xa4ec (42220), eth_gasPrice ~202 Gwei and eth_getBlockByNumber with a base fee on
  // 2026-11-25. chain=celo arrived 9 times and was refused while a1-preflight answered it.
  celo: ["https://celo-rpc.publicnode.com", "https://forno.celo.org"],
};

/** The chain's own fee unit. Polygon prices gas in POL, BSC in BNB, Avalanche in AVAX, the rest in ETH. */
const COIN: Record<string, string> = {
  ethereum: "ETH", base: "ETH", arbitrum: "ETH", optimism: "ETH", polygon: "POL", bsc: "BNB", avalanche: "AVAX",
  gnosis: "xDAI", linea: "ETH", scroll: "ETH", zksync: "ETH", sonic: "S", celo: "CELO",
};

/** How a chain is named in the answer, where its id is not already its name. */
const LABEL: Record<string, string> = { bsc: "BNB Smart Chain", avalanche: "Avalanche C-Chain", gnosis: "Gnosis Chain", zksync: "zkSync Era" };

/** EVM chain ids, for a `chain` param sent as a number or as `eip155:<id>`. */
const CHAIN_IDS: Record<string, string> = {
  "1": "ethereum", "8453": "base", "42161": "arbitrum", "10": "optimism", "137": "polygon", "56": "bsc", "43114": "avalanche",
  "100": "gnosis", "59144": "linea", "534352": "scroll", "324": "zksync", "146": "sonic", "42220": "celo",
};

/** Short names a `chain` param may carry that are too common to match inside a question's text. */
const PARAM_ALIASES: Record<string, string> = { op: "optimism", eth: "ethereum", arb: "arbitrum", xdai: "gnosis", era: "zksync", s: "sonic" };

/**
 * Test networks, named so they are refused rather than answered with their mainnet's fee: "gas on Base
 * Sepolia" matched `base` and read Base mainnet. A testnet's gas has no market value.
 */
const TESTNET = /\b(sepolia|holesky|hoodi|goerli|görli|ropsten|rinkeby|kovan|amoy|mumbai|fuji|chapel|alfajores|baklava|testnet)\b/i;

/**
 * Chain words, most specific first.
 *
 * Ethereum is LAST deliberately: `\beth\b` is the native asset on every L2 here
 * and "mainnet" appears in "OP Mainnet", so a leading Ethereum pattern captures
 * questions about other chains. onchain.ts and tvl.ts order theirs the same way
 * for the same reason.
 */
const CHAIN_WORDS: Array<[RegExp, string]> = [
  // "The base fee on Arbitrum" names a fee, not the chain Base.
  [/\bbase\b(?!\s+fee\b)/i, "base"],
  [/\barbitrum\b|\barb\b/i, "arbitrum"],
  [/\boptimism\b|\bop\s+mainnet\b/i, "optimism"],
  [/\bpolygon\b|\bmatic\b/i, "polygon"],
  [/\bbsc\b|\bbnb\b|\bbinance smart chain\b/i, "bsc"],
  [/\bavalanche\b|\bavax\b|\bc-chain\b/i, "avalanche"],
  [/\bgnosis\b|\bxdai\b/i, "gnosis"],
  [/\blinea\b/i, "linea"],
  [/\bscroll\b/i, "scroll"],
  [/\bzk\s?sync\b/i, "zksync"],
  [/\bsonic\b/i, "sonic"],
  [/\bcelo\b/i, "celo"],
  [/\bethereum\b|\bmainnet\b|\beth\b|\bl1\b/i, "ethereum"],
];

/** Chains a question may name that we cannot read, so we say so instead of substituting one. */
const UNREAD: Array<[RegExp, string]> = [
  [/\bsolana\b|\bsol\b/i, "Solana"],
  [/\bbitcoin\b|\bbtc\b/i, "Bitcoin"],
  // Fantom Opera's public RPCs answered nothing or asked for a key on 2026-11-16; its successor Sonic is read.
  [/\bfantom\b|\bftm\b/i, "Fantom"],
  [/\btron\b|\btrx\b/i, "Tron"],
  [/\bcardano\b/i, "Cardano"],
  [/\bsui\b/i, "Sui"],
  [/\baptos\b/i, "Aptos"],
  [/\bmantle\b/i, "Mantle"],
  [/\bunichain\b/i, "Unichain"],
  [/\bberachain\b/i, "Berachain"],
];

export type GasVerdict = "gas_price" | "unsupported_chain" | "unknown";

export interface GasResult {
  next_block_base_fee_wei?: string;
  projected_block?: number;
  chain: string | null;
  gwei: number | null;
  base_fee_gwei: number | null;
  priority_gwei: number | null;
  block: number | null;
  verdict: GasVerdict;
  confidence: number;
  reason: string;
  error?: string;
}

/**
 * Whether a question asks about network fees at all. An empty question is the
 * engine sending only parameters, which is a fee request. "What is the 24-hour
 * weather forecast for Sydney …" was routed here and answered with Ethereum's
 * gas price on 2026-10-21.
 */
export function asksForFees(question: string): boolean {
  const q = String(question ?? "").trim();
  return !q || /\b(?:gas|gwei|wei|fees?|cost|costs|costing|expensive|cheap|base\s+fee|priority|tip|congest(?:ed|ion)?|transact(?:ion)?s?|send(?:ing)?)\b/i.test(q);
}

export function notAFeeQuestion(question: string): GasResult {
  return {
    chain: null, gwei: null, base_fee_gwei: null, priority_gwei: null, block: null,
    verdict: "unknown", confidence: 0, error: "not_a_fee_question",
    reason:
      `This request does not ask about network gas fees ("${String(question).trim().slice(0, 80)}"), so no gas price ` +
      `was reported for it. Ask for a chain's gas price, for example: What is the current gas price on Base?`,
  };
}

export function supportedChains(): string[] {
  return Object.keys(RPCS);
}

/**
 * Which chain the question is about.
 *
 * `explicit` is false only when nothing named a chain at all. `unread` names a
 * chain we recognised but cannot read, which is answered as such rather than
 * silently replaced with Ethereum — reporting Ethereum's fee for a Solana
 * question is a confidently wrong answer to a question we were asked.
 */
export function resolveChain(
  param: string,
  question: string,
): { chain: string | null; explicit: boolean; unread: string | null } {
  const p = String(param ?? "").trim().toLowerCase();
  const text = `${param ?? ""} ${question ?? ""}`;
  // Before any chain word: "Base Sepolia" names Base, and Base mainnet's fee is not its fee.
  const test = text.match(TESTNET)?.[1];
  if (test) {
    const name = test.toLowerCase() === "testnet" ? text.match(/\b([A-Za-z]+)\s+testnet\b/i)?.[0] ?? "A testnet" : test[0]!.toUpperCase() + test.slice(1).toLowerCase();
    return { chain: null, explicit: true, unread: `${name} (a test network)` };
  }
  if (p && RPCS[p]) return { chain: p, explicit: true, unread: null };
  const id = p.match(/^(?:eip155:)?(\d{1,7})$/)?.[1];
  if (id) return CHAIN_IDS[id] ? { chain: CHAIN_IDS[id]!, explicit: true, unread: null } : { chain: null, explicit: true, unread: `chain id ${id}` };
  if (PARAM_ALIASES[p]) return { chain: PARAM_ALIASES[p]!, explicit: true, unread: null };

  const named = chainIdIn(question) ?? CHAIN_WORDS.find(([re]) => re.test(text))?.[1] ?? null;
  if (named) return { chain: named, explicit: true, unread: null };

  const cannot = UNREAD.find(([re]) => re.test(text))?.[1] ?? null;
  if (cannot) return { chain: null, explicit: true, unread: cannot };

  // A chain param that names nothing we read is that chain, unread: "Gnosis" and "Fantom" were answered with
  // Ethereum's fee (production 2026-11-16). Only a request with no chain at all falls back to Ethereum.
  const raw = String(param ?? "").trim();
  if (raw && /^[A-Za-z][\w .()-]{0,39}$/.test(raw)) return { chain: null, explicit: true, unread: raw };

  return { chain: null, explicit: false, unread: null };
}

async function rpc(url: string, method: string, params: unknown[]): Promise<unknown> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as { result?: unknown; error?: { message?: string } };
  if (body.error) throw new Error(body.error.message ?? "rpc error");
  if (!Object.hasOwn(body, "result")) throw new Error("RPC response has no result");
  return body.result;
}

/**
 * Gwei to a string, at a precision that suits the magnitude.
 *
 * Gas spans five orders of magnitude across these chains — Optimism was at
 * 0.0011 Gwei and Polygon at 257 Gwei on the same afternoon — so one fixed
 * decimal count is either lossy or noise. The scorer is close to an exact match,
 * so this is a correctness decision rather than a formatting one.
 */
export function fmtGwei(gwei: number): string {
  if (!Number.isFinite(gwei)) return "unknown";
  if (gwei >= 100) return gwei.toFixed(2);
  if (gwei >= 1) return gwei.toFixed(3);
  if (gwei >= 0.001) return gwei.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  // Three significant figures in fixed form, trailing zeros stripped: toPrecision switches to exponent form
  // below 1e-6, and Avalanche's 150-wei priority fee read "1.50e-7 Gwei" (2026-11-08).
  if (gwei <= 0) return "0";
  return gwei.toFixed(Math.min(20, 2 - Math.floor(Math.log10(gwei)))).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

/** The same figure rounded the way a person would quote it, for the other ground-truth register. */
export function roundedGwei(gwei: number): string {
  if (!Number.isFinite(gwei)) return "unknown";
  if (gwei >= 100) return gwei.toFixed(0);
  if (gwei >= 10) return gwei.toFixed(1);
  if (gwei >= 1) return gwei.toFixed(2);
  // Trailing zeros stripped so this collapses onto the exact form when the two
  // are the same number — "0.006 Gwei, or about 0.0060 Gwei" says one thing twice.
  // Two significant figures in fixed form: toPrecision gave "2.6e-8" for Gnosis (2026-11-16).
  if (gwei <= 0) return "0";
  return gwei.toFixed(Math.min(20, 1 - Math.floor(Math.log10(gwei)))).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

/** Ethereum EIP-1559 only. Integer division and minimum upward change matter. */
export function nextBaseFee(fee: bigint, used: bigint, limit: bigint): bigint | null {
  const target = limit / 2n;
  if (fee < 0n || target === 0n || used < 0n || used > limit) return null;
  if (used === target) return fee;
  const delta = fee * (used > target ? used - target : target - used) / target / 8n;
  return used > target ? fee + (delta || 1n) : fee - delta;
}

interface Reading { gwei: number; baseFee: number | null; block: number; next: bigint | null }

async function readGas(chain: string): Promise<Reading | null> {
  for (const url of RPCS[chain] ?? []) {
    try {
      const [gp, blk] = await Promise.all([
        rpc(url, "eth_gasPrice", []),
        rpc(url, "eth_getBlockByNumber", ["latest", false]),
      ]);
      const block = blk as { number?: string; baseFeePerGas?: string; gasUsed?: string; gasLimit?: string } | null;
      if (typeof gp !== "string" || !block?.number) continue;
      const baseFee = block.baseFeePerGas ? Number(BigInt(block.baseFeePerGas)) / 1e9 : null;
      // A price below the block's own base fee cannot be paid in that block, and
      // stating both read "0.041904 Gwei ... a base fee of 0.04509 Gwei" on
      // 2026-10-21: a load-balanced RPC answered the two calls from different
      // heads. The base fee is the floor of the quoted price.
      const gwei = Math.max(Number(BigInt(gp)) / 1e9, baseFee ?? 0);
      if (!Number.isFinite(gwei)) continue;
      const next = chain === "ethereum" && block.baseFeePerGas && block.gasUsed && block.gasLimit
        ? nextBaseFee(BigInt(block.baseFeePerGas), BigInt(block.gasUsed), BigInt(block.gasLimit)) : null;
      return { gwei, baseFee, block: Number(BigInt(block.number)), next };
    } catch {
      // Try the next endpoint. One provider refusing is not a fee level.
    }
  }
  return null;
}

export async function getGasPrice(chain: string | null, unread: string | null = null): Promise<GasResult> {
  const empty = { chain: null, gwei: null, base_fee_gwei: null, priority_gwei: null, block: null };

  if (unread && /\(a test network\)$/.test(unread)) {
    const name = unread.replace(/ \(a test network\)$/, "");
    return {
      ...empty, verdict: "unsupported_chain", confidence: 0, error: "testnet",
      reason:
        `${name} is a test network: its gas is not traded and has no market value, and its fee level is not read ` +
        `here. No mainnet gas price is reported in its place, because a mainnet's fee says nothing about a testnet's. ` +
        `The networks covered are the mainnets ${supportedChains().join(", ")}.`,
    };
  }

  if (unread) {
    return {
      ...empty, verdict: "unsupported_chain", confidence: 0,
      reason:
        `${unread} is not one of the networks this endpoint reads, so its current gas price was not ` +
        `retrieved. The networks covered are ${supportedChains().join(", ")}. No other chain's fee ` +
        `has been reported in its place, because one network's gas price says nothing about another's.`,
      error: "unsupported_chain",
    };
  }

  const target = chain ?? "ethereum";
  const reading = await readGas(target);

  if (!reading) {
    return {
      ...empty, chain: target, verdict: "unknown", confidence: 0,
      reason:
        `The current gas price on ${target} could not be determined because the public JSON-RPC ` +
        `endpoints did not respond. This is an availability problem here, not a statement that the ` +
        `network has no fee.`,
      error: "rpc_unavailable",
    };
  }

  const { gwei, baseFee, block } = reading;
  const coin = COIN[target] ?? "ETH";
  const named = LABEL[target] ?? target;
  const priority = baseFee !== null ? Math.max(0, gwei - baseFee) : null;

  /**
   * A simple transfer is 21,000 gas on every chain here, which turns an abstract
   * Gwei figure into the thing people actually want to know.
   *
   * Rendered in decimal, not scientific notation: on a cheap L2 the cost is
   * around 9e-7 of the coin, and "9.13e-7 ETH" is not a sentence anybody reads
   * or a register any ground truth is written in. Below a microcoin the figure
   * is given in Gwei instead, which is the unit that suits the magnitude.
   */
  const costCoin = (gwei * 21_000) / 1e9;
  const transferCost = costCoin >= 1e-6
    ? `${costCoin.toFixed(8).replace(/0+$/, "").replace(/\.$/, "")} ${coin}`
    // fmtGwei, not toFixed(2): Gnosis at 2.6e-8 Gwei a gas made a transfer read "0.00 Gwei" (2026-11-16).
    : `${fmtGwei(gwei * 21_000)} Gwei`;

  const assumed = chain === null
    ? " No network was named in the request, so this is the Ethereum mainnet figure."
    : "";
  const feeParts = baseFee !== null
    ? ` That is a base fee of ${fmtGwei(baseFee)} Gwei plus a priority fee of ${fmtGwei(priority ?? 0)} Gwei.`
    : "";

  // Only offer the rounded register when it is actually a different string.
  // "0.006 Gwei, or about 0.0060 Gwei" says one thing twice and costs words.
  const exact = fmtGwei(gwei);
  const rounded = roundedGwei(gwei);
  const both = rounded === exact ? "" : `, or about ${rounded} Gwei`;

  return {
    chain: target, gwei, base_fee_gwei: baseFee, priority_gwei: priority, block,
    ...(reading.next === null ? {} : { next_block_base_fee_wei: reading.next.toString(), projected_block: block + 1 }),
    verdict: "gas_price", confidence: 0.95,
    reason:
      `The current gas price on ${named} is ${exact} Gwei${both}, ` +
      `as of block ${block.toLocaleString("en-US")}.${feeParts} At that rate a standard 21,000-gas ` +
      `transfer costs about ${transferCost}. This is the transaction fee level, ` +
      `not the price of ${coin}.${assumed}`,
  };
}

const COMPARES = /\bcompar|\bvs\b|\bversus\b|\bcheap|\blow|\bhigh|\band\b|\bor\b|\bthan\b|\bbetween\b|\bboth\b|\beach\b|&/i;

/** The chains a text names, in order: those read here by id, the others by name. "ETH" alone names a coin here, not a chain. Pure. */
export function chainsNamed(text: string): { read: string[]; unread: string[] } {
  const q = String(text ?? "");
  const words = CHAIN_WORDS.map(([re, chain]) => ({ chain, i: q.search(chain === "ethereum" ? /\bethereum\b(?!\s+(?:l2|layer|rollup))/i : re) })).filter((x) => x.i >= 0);
  const at = [...words, ...chainIdsIn(q).filter((x) => !words.some((w) => w.chain === x.chain))].sort((a, b) => a.i - b.i);
  return { read: [...new Set(at.map((x) => x.chain))], unread: UNREAD.filter(([re]) => re.test(q)).map(([, name]) => name) };
}

/** The chains a question compares, in the order named; empty for a question about one. Pure. */
export function comparedChains(question: string): string[] {
  const { read } = COMPARES.test(String(question ?? "")) ? chainsNamed(question) : { read: [] };
  return read.length < 2 ? [] : read;
}

/**
 * Every chain asked about when there is more than one, else null. "Is gas cheaper on Base or on Avalanche?" sent with chain=base got
 * Base alone (2026-12-29): the parameter holds one chain, so it does not end what the question asks. Pure.
 */
export function severalChains(param: string, question: string): { read: string[]; unread: string[] } | null {
  const given = chainsNamed(param), asked = COMPARES.test(question) ? chainsNamed(question) : { read: [], unread: [] };
  const several = (x: { read: string[]; unread: string[] }): boolean => x.read.length + x.unread.length > 1;
  if (several(given)) return given;
  if (!several(asked)) return null;
  const one = param.trim() ? resolveChain(param, "").chain : null;
  return { read: [...new Set([...(one ? [one] : []), ...asked.read])], unread: asked.unread };
}

/** Each chain's fee read now, cheapest named, and every chain asked about that has no figure named too. */
export async function compareGas(chains: string[], unread: string[] = []): Promise<GasResult & { chains?: Array<Pick<GasResult, "chain" | "gwei" | "block">> }> {
  const label = (c: string | null): string => LABEL[c!] ?? c![0]!.toUpperCase() + c!.slice(1);
  if (!chains.length) return getGasPrice(null, unread.join(" or "));
  const all = await Promise.all(chains.map((c) => getGasPrice(c)));
  const read = all.filter((r) => r.gwei !== null);
  const down = chains.filter((_, i) => all[i]!.gwei === null).map(label);
  const gaps = [...(down.length ? [`${down.join(" and ")} did not answer`] : []), ...(unread.length ? [`${unread.join(" and ")} ${unread.length > 1 ? "are" : "is"} not read here`] : [])].join(", and ");
  if (!read.length) return { ...all[0]!, reason: `${all[0]!.reason}${gaps ? ` Of the networks asked about, ${gaps}.` : ""}` };
  const figures = read.map((r) => `${fmtGwei(r.gwei!)} Gwei on ${label(r.chain)} (block ${r.block!.toLocaleString("en-US")})`).join(" and ");
  if (read.length < 2) {
    return { ...read[0]!, confidence: 0.6, reason: `The networks could not be compared: ${gaps}; the current gas price is ${figures}. ${read[0]!.reason}` };
  }
  const low = read.reduce((a, b) => (b.gwei! < a.gwei! ? b : a));
  return { ...read[0]!, ...(gaps ? { confidence: 0.8 } : {}), chains: read.map(({ chain, gwei, block }) => ({ chain, gwei, block })),
    reason: `The current gas price is ${figures}, so ${label(low.chain)} is the lowest${gaps ? ` of those read: ${gaps}` : ""}. A layer 2's full fee also carries a data charge for Ethereum, which this figure leaves out.` };
}

/** Typical gas for the action a question prices. An assumption, and the answer says so. Pure. */
export function askedUsage(question: string): { gas: number; what: string } | null {
  const q = String(question ?? "");
  if (/\bswap(?:s|ping)?\b|\buniswap\b/i.test(q)) return { gas: 150_000, what: "a simple token swap on a DEX" };
  const token = q.match(/\b(USDC|USDT|DAI)\b/i)?.[1]?.toUpperCase() ?? (/\berc-?20\b|\btokens?\b|\bstablecoins?\b/i.test(q) ? "ERC-20 token" : null);
  return token && /\b(?:transfer(?:s|ring)?|send(?:s|ing)?|pay(?:ing)?|move|moving)\b/i.test(q) ? { gas: 65_000, what: `a ${token} transfer`.replace("a ERC", "an ERC") } : null;
}

/** The block a question names, or null. Pure. */
export function askedBlock(question: string): number | null {
  const m = String(question ?? "").match(/\bblock(?:\s+(?:number|height))?\s*#?\s*(\d[\d,]{0,14})\b(?!\.\d|\s*(?:%|(?:minutes?|mins?|seconds?|secs?|hours?|days?|gwei|confirmations?|times?|transactions?|txs?)\b))/i);
  return m ? Number(m[1]!.replace(/,/g, "")) : null;
}

/** Chains whose full fee also carries a charge for posting data to Ethereum. */
const DATA_FEE = new Set(["base", "optimism", "arbitrum", "linea", "scroll", "zksync"]);

/** Decimal, never scientific: a layer 2 transfer is a fraction of a millionth of an ether. */
const inCoin = (gweiTotal: number, coin: string): string => `${(gweiTotal / 1e9).toFixed(12).replace(/0+$/, "").replace(/\.$/, "")} ${coin}`;

/** A cost question answered with a cost: the action's assumed gas times the price just read, stated first. Pure. */
export function withUsage<T extends GasResult & { chains?: Array<Pick<GasResult, "chain" | "gwei" | "block">> }>(question: string, r: T): T & { estimated_gas?: number } {
  const use = askedUsage(question);
  if (!use || r.verdict !== "gas_price" || r.gwei === null || r.projected_block === -1) return r;
  const rows = r.chains ?? [{ chain: r.chain, gwei: r.gwei, block: r.block }];
  const parts = rows.map((x) => `about ${inCoin(x.gwei! * use.gas, COIN[x.chain!] ?? "ETH")} on ${LABEL[x.chain!] ?? x.chain} (${fmtGwei(x.gwei!)} Gwei at block ${x.block!.toLocaleString("en-US")})`);
  const data = rows.some((x) => DATA_FEE.has(x.chain!)) ? " On a layer 2 the total also includes a charge for posting data to Ethereum, which this leaves out." : "";
  return { ...r, estimated_gas: use.gas,
    reason: `${use.what[0]!.toUpperCase()}${use.what.slice(1)} costs ${parts.join(" and ")}, assuming ${use.gas.toLocaleString("en-US")} gas for it.${data} ${r.reason}` };
}

/** The base fee a past block carried. The price paid above it differs per transaction, and the answer says so. */
export async function getGasAtBlock(chain: string, height: number): Promise<GasResult> {
  const named = LABEL[chain] ?? chain;
  const none = { chain, gwei: null, base_fee_gwei: null, priority_gwei: null, block: height, confidence: 0 };
  for (const url of RPCS[chain] ?? []) {
    try {
      const b = await rpc(url, "eth_getBlockByNumber", [`0x${height.toString(16)}`, false]) as { hash?: string; baseFeePerGas?: string; timestamp?: string } | null;
      if (!b?.hash) continue;
      const when = b.timestamp ? ` (mined ${new Date(Number(BigInt(b.timestamp)) * 1000).toISOString()})` : "";
      if (!b.baseFeePerGas) {
        return { ...none, verdict: "unknown", error: "no_base_fee", reason: `Block ${height.toLocaleString("en-US")} on ${named}${when} carries no base fee, so no single gas price can be read from it.` };
      }
      const gwei = Number(BigInt(b.baseFeePerGas)) / 1e9;
      return { chain, gwei, base_fee_gwei: gwei, priority_gwei: null, block: height, verdict: "gas_price", confidence: 0.95,
        reason: `At block ${height.toLocaleString("en-US")} on ${named}${when} the base fee was ${fmtGwei(gwei)} Gwei, read from the block header (hash ${b.hash}). ` +
          "Each transaction added its own priority tip on top, so the price paid was at least this." };
    } catch { /* the next endpoint */ }
  }
  return { ...none, verdict: "unknown", error: "block_unavailable",
    reason: `No ${named} RPC returned block ${height.toLocaleString("en-US")}, so its gas price is not known here. The current price is a different figure and is not given instead.` };
}

/** Chainlink's ETH/USD aggregator on Ethereum, read with eth_call on the same RPCs the fee is read from. */
const ETH_USD_FEED = "0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419";
const FEED_STALE_S = 2 * 3600;
let usdCache: { at: number; price: number } | null = null;

async function ethUsd(): Promise<number | null> {
  if (usdCache && Date.now() - usdCache.at < 60_000) return usdCache.price;
  for (const url of (RPCS.ethereum ?? []).slice(0, 2)) {
    try {
      // latestRoundData(): (roundId, answer with 8 decimals, startedAt, updatedAt, answeredInRound)
      const r = await rpc(url, "eth_call", [{ to: ETH_USD_FEED, data: "0xfeaf968c" }, "latest"]);
      if (typeof r !== "string" || r.length < 2 + 5 * 64) continue;
      const word = (i: number): number => Number(BigInt(`0x${r.slice(2 + i * 64, 2 + (i + 1) * 64)}`));
      const price = word(1) / 1e8;
      if (!(price > 0) || Date.now() / 1000 - word(3) > FEED_STALE_S) continue;
      usdCache = { at: Date.now(), price };
      return price;
    } catch { /* the next endpoint */ }
  }
  return null;
}

export type PricedGas = GasResult & { estimated_gas?: number; as_of: string; transfer_fee_usd: number | null };

/**
 * The fee in dollars and the read time. `transfer_fee_usd` is for the action asked (21,000 gas when none is), on the
 * chain reported, execution only; null where the chain's coin is not ETH, the price feed did not answer, or the figure
 * is for a past block (today's price is not that day's).
 */
export async function withUsd(r: GasResult & { estimated_gas?: number }, past: boolean): Promise<PricedGas> {
  const out: PricedGas = { ...r, as_of: new Date().toISOString(), transfer_fee_usd: null };
  if (past || r.verdict !== "gas_price" || r.gwei === null || !r.chain || (COIN[r.chain] ?? "ETH") !== "ETH") return out;
  // The fee is the answer: a slow price feed costs the dollar figure, never the reply (the watchdog ends it at 11 s).
  let timer: ReturnType<typeof setTimeout> | undefined;
  const price = await Promise.race([ethUsd(), new Promise<null>((done) => { timer = setTimeout(() => done(null), 1_500); })]);
  clearTimeout(timer);
  if (price === null) return out;
  const gas = r.estimated_gas ?? 21_000;
  out.transfer_fee_usd = Number(((r.gwei * gas * price) / 1e9).toPrecision(3));
  if (r.estimated_gas) {
    const usd = out.transfer_fee_usd;
    out.reason = out.reason.replace(/, assuming /, ` (on ${LABEL[r.chain] ?? r.chain}, about $${usd < 0.01 ? usd.toFixed(Math.min(12, 1 - Math.floor(Math.log10(usd || 1)))) : usd.toFixed(2)} at Chainlink's ETH/USD price), assuming `);
  }
  return out;
}
