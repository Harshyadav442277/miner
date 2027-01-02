/**
 * DEX quotes for /swap-route, read with one `eth_call` at one pinned block.
 *
 * Every figure comes from the venue's own contract: the Uniswap v3, Uniswap v4,
 * PancakeSwap v3 and Aerodrome Slipstream quoters run the swap against the pools'
 * state and revert, a v2 router applies its reserves, and Curve's pool answers
 * get_dy. Multicall3 puts them in one call, so all quotes see the same state and
 * no aggregator's API is involved. Nothing here can send a transaction.
 */
const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11";
const NATIVE = "0x0000000000000000000000000000000000000000";
/** How long each step may take: the two heads, the whole trade, its parts, and the parts again from the other provider: 8.5 s in all. */
export const STEP_MS = { head: 2_000, whole: 3_000, parts: 2_000, spare: 1_500 } as const;

export interface Token { address: string; decimals: number }
type Kind = "v3" | "slipstream" | "v4" | "v2" | "curve";
interface Venue { name: string; kind: Kind; address: string; /** v3 fees, v4 [fee, spacing] pairs, slipstream tick spacings. */ tiers?: number[][] }
interface Chain { rpcs: string[]; tokens: Record<string, Token>; venues: Venue[] }

const V3_TIERS = [[100], [500], [3000], [10000]];
const CAKE_TIERS = [[100], [500], [2500], [10000]];
const V4_TIERS = [[100, 1], [500, 10], [3000, 60]];
const CAKE_QUOTER = "0xB048Bbc1Ee6b733FFfCFb9e9CeF7375518e25997";
const CBBTC = "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf";

export const CHAINS: Record<string, Chain> = {
  ethereum: {
    rpcs: ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org"],
    tokens: {
      WETH: { address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", decimals: 18 }, USDC: { address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6 },
      USDT: { address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", decimals: 6 }, DAI: { address: "0x6B175474E89094C44Da98b954EedeAC495271d0F", decimals: 18 },
      WBTC: { address: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", decimals: 8 }, CBBTC: { address: CBBTC, decimals: 8 },
      LINK: { address: "0x514910771AF9Ca656af840dff83E8264EcF986CA", decimals: 18 }, UNI: { address: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", decimals: 18 },
      AAVE: { address: "0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9", decimals: 18 },
      // Each symbol() and decimals() below was read over the chain's public RPC on 2027-01-02.
      SHIB: { address: "0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE", decimals: 18 }, PEPE: { address: "0x6982508145454Ce325dDbE47a25d4ec3d2311933", decimals: 18 },
      LDO: { address: "0x5A98FcBEA516Cf06857215779Fd812CA3beF1B32", decimals: 18 }, MKR: { address: "0x9f8F72aA9304c8B593d555F12eF6589cC3A579A2", decimals: 18 },
      COMP: { address: "0xc00e94Cb662C3520282E6f5717214004A7f26888", decimals: 18 }, CRV: { address: "0xD533a949740bb3306d119CC777fa900bA034cd52", decimals: 18 },
      WSTETH: { address: "0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0", decimals: 18 }, ENS: { address: "0xC18360217D8F7Ab5e7c516566761Ea12Ce7F9D72", decimals: 18 },
      ENA: { address: "0x57e114B691Db790C35207b2e685D4A43181e6061", decimals: 18 }, ONDO: { address: "0xfAbA6f8e4a5E8Ab82F62fe7C39859FA577269BE3", decimals: 18 },
      GRT: { address: "0xc944E90C64B2c07662A292be6244BDf05Cda44a7", decimals: 18 }, USDE: { address: "0x4c9EDD5852cd905f086C759E8383e09bff1E68B3", decimals: 18 },
      PYUSD: { address: "0x6c3ea9036406852006290770BEdFcAbA0e23A0e8", decimals: 6 }, EURC: { address: "0x1aBaEA1f7C830bD89Acc67eC4af516284b1bC33c", decimals: 6 },
      APE: { address: "0x4d224452801ACEd8B2F0aebE155379bb5D594381", decimals: 18 }, SUSHI: { address: "0x6B3595068778DD592e39A122f4f5a5cF09C90fE2", decimals: 18 },
      ARB: { address: "0xB50721BCf8d664c30412Cfbc6cf7a15145234ad1", decimals: 18 },
    },
    venues: [
      { name: "Uniswap v3", kind: "v3", address: "0x61fFE014bA17989E743c5F6cB21bF9697530B21e", tiers: V3_TIERS },
      { name: "Uniswap v4", kind: "v4", address: "0x52f0e24d1c21c8a0cb1e5a5dd6198556bd9e1203", tiers: V4_TIERS },
      { name: "PancakeSwap v3", kind: "v3", address: CAKE_QUOTER, tiers: CAKE_TIERS },
      { name: "Uniswap v2", kind: "v2", address: "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D" },
      { name: "SushiSwap v2", kind: "v2", address: "0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F" },
      { name: "Curve TricryptoUSDC", kind: "curve", address: "0x7F86Bf177Dd4F3494b841a37e810A34dD56c829B" },
    ],
  },
  base: {
    rpcs: ["https://mainnet.base.org", "https://base-rpc.publicnode.com"],
    tokens: {
      WETH: { address: "0x4200000000000000000000000000000000000006", decimals: 18 }, USDC: { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", decimals: 6 },
      DAI: { address: "0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb", decimals: 18 }, CBBTC: { address: CBBTC, decimals: 8 },
      AERO: { address: "0x940181a94A35A4569E4529A3CDfB74e38FD98631", decimals: 18 }, EURC: { address: "0x60a3E35Cc302bFA44Cb288Bc5a4F316Fdb1adb42", decimals: 6 },
    },
    venues: [
      { name: "Uniswap v3", kind: "v3", address: "0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a", tiers: V3_TIERS },
      { name: "Uniswap v4", kind: "v4", address: "0x0d5e0f971ed27fbff6c2837bf31316121532048d", tiers: V4_TIERS },
      { name: "PancakeSwap v3", kind: "v3", address: CAKE_QUOTER, tiers: CAKE_TIERS },
      { name: "Aerodrome Slipstream", kind: "slipstream", address: "0x254cF9E1E6e233aa1AC962CB9B05b2cfeAaE15b0", tiers: [[1], [50], [100], [200]] },
      { name: "Uniswap v2", kind: "v2", address: "0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24" },
    ],
  },
  arbitrum: {
    rpcs: ["https://arb1.arbitrum.io/rpc", "https://arbitrum-one-rpc.publicnode.com"],
    tokens: {
      WETH: { address: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1", decimals: 18 }, USDC: { address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", decimals: 6 },
      USDT: { address: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", decimals: 6 }, DAI: { address: "0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1", decimals: 18 },
      WBTC: { address: "0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f", decimals: 8 }, ARB: { address: "0x912CE59144191C1204E64559FE8253a0e49E6548", decimals: 18 },
      LINK: { address: "0xf97f4df75117a78c1A5a0DBb814Af92458539FB4", decimals: 18 }, UNI: { address: "0xFa7F8980b0f1E64A2062791cc3b0871572f1F7f0", decimals: 18 },
    },
    venues: [
      { name: "Uniswap v3", kind: "v3", address: "0x61fFE014bA17989E743c5F6cB21bF9697530B21e", tiers: V3_TIERS },
      { name: "Uniswap v4", kind: "v4", address: "0x3972c00f7ed4885e145823eb7c655375d275a1c5", tiers: V4_TIERS },
      { name: "PancakeSwap v3", kind: "v3", address: CAKE_QUOTER, tiers: CAKE_TIERS },
      { name: "SushiSwap v2", kind: "v2", address: "0x1b02dA8Cb0d097eB8D57A175b88c7D8b47997506" },
    ],
  },
};

/** The coin order of the one Curve pool listed. */
const CURVE_COINS = ["USDC", "WBTC", "WETH"];
const STABLES = ["USDC", "USDT", "DAI"];

export interface Route {
  venue: string;
  /** Symbols in order; three when the route passes through another token. */
  path: string[];
  fee_tiers: string[];
  /** The pools it trades in: two routes can be split across only when they share none. */
  pools: string[];
  quote: (amount: bigint) => { to: string; data: string };
  read: (hex: string) => { out: bigint; gas: bigint } | null;
}

export const word = (v: bigint | number | string): string => BigInt(v).toString(16).padStart(64, "0");
const wordAt = (hex: string, i: number): bigint | null => (hex.length >= (i + 1) * 64 ? BigInt(`0x${hex.slice(i * 64, (i + 1) * 64)}`) : null);
const pad = (hex: string): string => hex.padEnd(Math.ceil(hex.length / 64) * 64, "0");

/** The amount out in word `out`, and the quoter's gas in word `gas` (or a fixed estimate). A zero output is no quote. */
const reader = (out: number, gas: number | bigint) => (hex: string): { out: bigint; gas: bigint } | null => {
  const o = wordAt(hex, out);
  const g = typeof gas === "bigint" ? gas : wordAt(hex, gas);
  return o && g !== null ? { out: o, gas: g } : null;
};

const pct = (fee: number): string => `${fee / 10_000}%`;

/** Every direct pool of a pair on a chain, and two-hop Uniswap v3 routes through the usual middle tokens. Pure. */
export function routesFor(chain: string, from: string, to: string): Route[] {
  const c = CHAINS[chain]!;
  const a = c.tokens[from]!, b = c.tokens[to]!;
  const routes: Route[] = [];
  const add = (v: Venue, tier: string, pool: string, quote: Route["quote"], read: Route["read"]): void => {
    routes.push({ venue: v.name, path: [from, to], fee_tiers: [tier], pools: [`${v.name}:${pool}:${[from, to].sort().join("-")}`], quote, read });
  };
  for (const v of c.venues) {
    for (const [t = 0, spacing = 0] of v.tiers ?? []) {
      if (v.kind === "v3" || v.kind === "slipstream") {
        const selector = v.kind === "v3" ? "0xc6a5026a" : "0x9e7defe6"; // quoteExactInputSingle, by fee or by tick spacing
        add(v, v.kind === "v3" ? pct(t) : `tick spacing ${t}`, String(t), (n) => ({ to: v.address, data: selector + word(a.address) + word(b.address) + word(n) + word(t) + word(0) }), reader(0, 3));
      } else if (v.kind === "v4") {
        // v4's deep ether pools hold the native coin, currency 0x0, which sorts first.
        const x = from === "WETH" ? NATIVE : a.address, y = to === "WETH" ? NATIVE : b.address;
        const zeroForOne = BigInt(x) < BigInt(y);
        const [c0, c1] = zeroForOne ? [x, y] : [y, x];
        add(v, pct(t), String(t), (n) => ({ to: v.address, data: "0xaa9d21cb" + word(32) + word(c0) + word(c1) + word(t) + word(spacing) + word(0) + word(zeroForOne ? 1 : 0) + word(n) + word(256) + word(0) }), reader(0, 1));
      }
    }
    if (v.kind === "v2") add(v, "0.3%", "v2", (n) => ({ to: v.address, data: "0xd06ca61f" + word(n) + word(64) + word(2) + word(a.address) + word(b.address) }), reader(3, 90_000n));
    const i = CURVE_COINS.indexOf(from), j = CURVE_COINS.indexOf(to);
    if (v.kind === "curve" && i >= 0 && j >= 0) add(v, "dynamic", "tricrypto", (n) => ({ to: v.address, data: "0x556d6e9f" + word(i) + word(j) + word(n) }), reader(0, 220_000n));
  }
  const v3 = c.venues.find((v) => v.name === "Uniswap v3")!;
  const feesOf = (x: string, y: string): number[] => (STABLES.includes(x) && STABLES.includes(y) ? [100] : [500, 3000]);
  for (const mid of ["WETH", "USDC", "USDT"].filter((m) => c.tokens[m] && m !== from && m !== to)) {
    for (const f1 of feesOf(from, mid)) for (const f2 of feesOf(mid, to)) {
      const bytes = [a.address, c.tokens[mid]!.address, b.address].map((t) => t.slice(2).toLowerCase());
      const path = bytes[0]! + f1.toString(16).padStart(6, "0") + bytes[1]! + f2.toString(16).padStart(6, "0") + bytes[2]!;
      routes.push({
        venue: v3.name, path: [from, mid, to], fee_tiers: [pct(f1), pct(f2)],
        pools: [`${v3.name}:${f1}:${[from, mid].sort().join("-")}`, `${v3.name}:${f2}:${[mid, to].sort().join("-")}`],
        quote: (n) => ({ to: v3.address, data: "0xcdca1753" + word(64) + word(n) + word(path.length / 2) + pad(path) }), read: reader(0, 3), // quoteExactInput
      });
    }
  }
  return routes;
}

/** tryAggregate(false, calls): one venue reverting leaves the others standing. Pure. */
export function encodeBatch(calls: Array<{ to: string; data: string }>): string {
  let heads = "", tails = "";
  let offset = calls.length * 32;
  for (const { to, data } of calls) {
    const d = data.slice(2);
    const body = word(to) + word(64) + word(d.length / 2) + pad(d);
    heads += word(offset);
    tails += body;
    offset += body.length / 2;
  }
  return "0xbce38bd7" + word(0) + word(64) + word(calls.length) + heads + tails;
}

/** Each call's return data without 0x, or null where it reverted. Null when the reply is not a whole result. Pure. */
export function decodeBatch(result: string, n: number): Array<string | null> | null {
  const hex = String(result ?? "").slice(2);
  const at = (i: number): number => Number(wordAt(hex, i) ?? NaN);
  if (at(0) !== 32 || at(1) !== n) return null;
  const out: Array<string | null> = [];
  for (let k = 0; k < n; k++) {
    const p = 2 + at(2 + k) / 32;
    const q = p + at(p + 1) / 32;
    const len = at(q) * 2;
    if (!Number.isInteger(q) || !Number.isInteger(len) || hex.length < (q + 1) * 64 + len) return null;
    out.push(at(p) === 1 && len >= 64 ? hex.slice((q + 1) * 64, (q + 1) * 64 + len) : null);
  }
  return out;
}

export async function rpc<T>(url: string, method: string, params: unknown[], timeoutMs: number): Promise<T | null> {
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    if (!r.ok) return null;
    const body = (await r.json()) as { result?: T; error?: unknown };
    return body.error || body.result === undefined ? null : body.result;
  } catch {
    return null;
  }
}

/**
 * Quotes at one block from one provider: the return data, null where the venue reverted, undefined where the provider
 * did not answer. Four to a call: a quoter walking a thin pool can burn tens of millions of gas, and one such pool put
 * a whole batch past the providers' 50 million limit (Base and Arbitrum, live, 2026-12-25).
 */
export async function quoteAll(url: string, block: string, calls: Array<{ to: string; data: string }>, timeoutMs: number): Promise<Array<string | null | undefined>> {
  const size = 4;
  const chunks = Array.from({ length: Math.ceil(calls.length / size) }, (_, k) => calls.slice(k * size, (k + 1) * size));
  const read = await Promise.all(chunks.map(async (chunk): Promise<Array<string | null | undefined>> => {
    const result = await rpc<string>(url, "eth_call", [{ to: MULTICALL3, data: encodeBatch(chunk) }, block], timeoutMs);
    return (result ? decodeBatch(result, chunk.length) : null) ?? chunk.map(() => undefined);
  }));
  return read.flat();
}
