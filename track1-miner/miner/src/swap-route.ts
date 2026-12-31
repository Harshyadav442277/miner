/**
 * OPTIMAL_EXECUTION_ROUTE — the best on-chain route for one stated trade, from
 * quotes the venues' own contracts give at one pinned block (swap-quotes.ts).
 *
 * Round one quotes the whole trade on every route, from two RPC providers at the
 * same block. Round two takes the five best and quotes every eighth of the trade,
 * which gives the price impact and the best way to divide it between them. Routes
 * are ranked by output less gas, so a hop that gains cents and burns dollars
 * loses. The answer is the best of the routes it lists, and says so: it does not
 * reach market makers, hooked v4 pools or venues outside the table.
 */
import { CHAINS, quoteAll, routesFor, rpc, STEP_MS, type Route } from "./swap-quotes";
import { askedSwap, baseUnits, type SwapAsk } from "./swap-ask";

/** Gas a quoter does not count: the base transaction, the router and the token transfers. An estimate. */
const OVERHEAD_GAS = 60_000n;
/** A split must beat the single route by this much of the output to be worth a second pool. */
const SPLIT_GAIN_BPS = 2;

export interface Leg { share_pct: number; venue: string; path: string[]; fee_tiers: string[]; amount_out_raw: string }
export interface SwapRouteResult {
  chain: string | null;
  sell_token: string | null;
  buy_token: string | null;
  amount_in: string | null;
  /** The bought token's smallest units; decimal text once a double cannot hold it exactly. */
  amount_out: number | string | null;
  amount_out_tokens: string | null;
  effective_price?: number;
  price_impact_pct?: number | null;
  gas_estimate?: string;
  gas_cost_in_buy_token?: string | null;
  route?: Leg[];
  alternatives?: Array<{ venue: string; path: string[]; fee_tiers: string[]; amount_out_tokens: string; behind_best_pct: number }>;
  routes_quoted?: number;
  /** Routes no provider answered for; above zero, a better one may exist. */
  routes_unread?: number;
  block_number?: number;
  block_time?: string;
  providers_agree?: boolean | null;
  verdict: "route_found" | "providers_disagree" | "no_route" | "insufficient_input" | "unknown";
  confidence: number;
  reason: string;
  error?: string;
}

/** Base units as decimal text, trimmed. Pure. */
export function units(raw: bigint, decimals: number): string {
  const s = raw.toString().padStart(decimals + 1, "0");
  const part = s.slice(s.length - decimals).replace(/0+$/, "");
  return s.slice(0, s.length - decimals) + (part ? `.${part}` : "");
}

const shown = (t: string): string => (t === "WETH" ? "ETH" : t === "CBBTC" ? "cbBTC" : t);
const grouped = (text: string, digits = 6): string => {
  const [w = "0", p = ""] = text.split(".");
  const cut = p.slice(0, Math.max(digits, p.search(/[1-9]/) + 3)).replace(/0+$/, "");
  return BigInt(w).toLocaleString("en-US") + (cut ? `.${cut}` : "");
};
const describe = (r: { venue: string; path: string[]; fee_tiers: string[] }): string =>
  r.path.length === 2 ? `the ${r.venue} ${r.path.map(shown).join("/")} pool (${r.fee_tiers[0]})` : `${r.venue} via ${shown(r.path[1]!)} (${r.fee_tiers.join(" then ")})`;

export interface Quoted { route: Route; out: bigint; gas: bigint; net: bigint }
export interface Plan { legs: Array<{ route: Route; share: number; out: bigint }>; out: bigint; gas: bigint; net: bigint }

/** The trade is divided in eighths, over at most this many leading routes. */
const PARTS = 8;
const LEADERS = 5;

/**
 * The best plan: every division of the trade in eighths over the leading routes, where two routes that share a pool are
 * never used together (each quote assumes the pool to itself). `parts[i][k]` is route i's quote for k eighths. With five
 * routes that is under 500 combinations, so all of them are tried. One route is kept unless dividing gains
 * SPLIT_GAIN_BPS after gas. Pure.
 */
export function bestPlan(ranked: Quoted[], parts: Array<Array<{ out: bigint; gas: bigint } | null>>, gasCost: (gas: bigint) => bigint): Plan {
  const top = ranked[0]!;
  const single: Plan = { legs: [{ route: top.route, share: 100, out: top.out }], out: top.out, gas: top.gas + OVERHEAD_GAS, net: top.net };
  let best = single;
  const divide = (i: number, left: number, legs: Plan["legs"], out: bigint, gas: bigint): void => {
    if (left === 0) {
      const net = out - gasCost(gas);
      if (net > best.net) best = { legs, out, gas, net };
      return;
    }
    if (i === parts.length) return;
    divide(i + 1, left, legs, out, gas);
    const route = ranked[i]!.route;
    if (legs.some((l) => l.route.pools.some((p) => route.pools.includes(p)))) return;
    for (let k = 1; k <= left; k++) {
      const q = parts[i]![k];
      if (q) divide(i + 1, left - k, [...legs, { route, share: (100 * k) / PARTS, out: q.out }], out + q.out, gas + q.gas);
    }
  };
  divide(0, PARTS, [], 0n, OVERHEAD_GAS);
  best.legs.sort((a, b) => b.share - a.share);
  return best.net - single.net >= (single.out * BigInt(SPLIT_GAIN_BPS)) / 10_000n ? best : single;
}

interface Head { url: string; number: number; time: number; baseFee: bigint }
async function head(url: string): Promise<Head | null> {
  const b = await rpc<{ number?: string; timestamp?: string; baseFeePerGas?: string }>(url, "eth_getBlockByNumber", ["latest", false], STEP_MS.head);
  return b?.number && b.timestamp ? { url, number: Number(b.number), time: Number(b.timestamp), baseFee: BigInt(b.baseFeePerGas ?? "0x0") } : null;
}

const refuse = (ask: Partial<SwapAsk>, verdict: SwapRouteResult["verdict"], error: string, reason: string): SwapRouteResult =>
  ({ chain: ask.chain ?? null, sell_token: ask.from ? shown(ask.from) : null, buy_token: ask.to ? shown(ask.to) : null, amount_in: ask.amount ?? null,
    amount_out: null, amount_out_tokens: null, verdict, confidence: verdict === "no_route" ? 0.8 : 0, error, reason });

export async function findRoute(question: string, pair = "", from = "", to = "", amountText = "", chainText = ""): Promise<SwapRouteResult> {
  const ask = askedSwap(question, pair, from, to, amountText, chainText);
  if ("problem" in ask) return refuse({}, "insufficient_input", ask.code, ask.problem);
  const chain = CHAINS[ask.chain]!;
  const sell = chain.tokens[ask.from]!, buy = chain.tokens[ask.to]!;
  const amount = baseUnits(ask.amount, sell.decimals);
  if (amount === null) return refuse(ask, "insufficient_input", "invalid_amount", `${shown(ask.from)} has ${sell.decimals} decimals, so ${ask.amount} cannot be sold exactly.`);
  if (amount < BigInt(PARTS) || amount >= 2n ** 112n) return refuse(ask, "insufficient_input", "invalid_amount", `An amount of ${ask.amount} ${shown(ask.from)} is outside what the venues can quote.`);
  const trade = `${grouped(ask.amount, 18)} ${shown(ask.from)}`;
  const outage = `Unknown: no ${ask.chain} RPC provider returned quotes for selling ${trade} for ${shown(ask.to)}. This is an outage, not a lack of liquidity.`;

  const heads = (await Promise.all(chain.rpcs.map(head))).filter((h): h is Head => h !== null).sort((a, b) => a.number - b.number);
  const at = heads[0]; // the lower head, so both providers hold the state
  if (!at) return refuse(ask, "unknown", "upstream_unavailable", outage);
  const block = `0x${at.number.toString(16)}`;
  const routes = routesFor(ask.chain, ask.from, ask.to);
  // What ether costs in the bought token, for the gas: from the trade itself when ether is one side, else two small quotes.
  const cent = 10n ** 16n;
  const reference = ask.from !== "WETH" && ask.to !== "WETH" ? routesFor(ask.chain, "WETH", ask.to).filter((r) => r.venue === "Uniswap v3" && r.path.length === 2) : [];
  const calls = [...routes.map((r) => r.quote(amount)), ...reference.map((r) => r.quote(cent))];
  const replies = await Promise.all(heads.map((h) => quoteAll(h.url, block, calls, STEP_MS.whole)));
  /** The first provider's answer to call `i`; undefined when no provider gave one. */
  const said = (i: number): string | null | undefined => replies.map((r) => r[i]).find((x) => x !== undefined);
  const unread = routes.filter((_, i) => said(i) === undefined).length;
  const quotes = routes.flatMap((route, i) => { const d = said(i); const q = d ? route.read(d) : null; return q ? [{ route, i, ...q }] : []; });
  if (!quotes.length && unread) return refuse(ask, "unknown", "upstream_unavailable", outage);
  if (!quotes.length) return refuse(ask, "no_route", "no_liquidity", `No quoted venue on ${ask.chain} can fill ${trade} into ${shown(ask.to)} at block ${at.number}: all ${routes.length} routes reverted or returned nothing. Venues outside this table were not asked.`);

  const top = quotes.reduce((a, b) => (b.out > a.out ? b : a));
  const refs = reference.map((r, i) => { const d = said(routes.length + i); return d ? r.read(d)?.out ?? 0n : 0n; });
  const [num, den] = ask.to === "WETH" ? [1n, 1n] : ask.from === "WETH" ? [top.out, amount] : [refs.reduce((a, b) => (b > a ? b : a), 0n), cent];
  const gasCost = (gas: bigint): bigint => (gas * at.baseFee * num) / den;
  const ranked = quotes.map((q) => ({ ...q, net: q.out - gasCost(q.gas + OVERHEAD_GAS) })).sort((a, b) => (b.net > a.net ? 1 : b.net < a.net ? -1 : 0));
  const leaders = ranked.slice(0, LEADERS);
  const tiny = amount / 1000n;
  // Two providers agree when every leading route that both of them read has the same output in both.
  const both = leaders.filter((q) => replies.length > 1 && replies.every((r) => r[q.i] !== undefined));
  const agree = both.length ? both.every((q) => new Set(replies.map((r) => String(r[q.i] ? q.route.read(r[q.i]!)?.out : null))).size === 1) : null;
  // For each leader: the tiny trade, then one to seven eighths.
  const partCalls = leaders.flatMap((q) => Array.from({ length: PARTS }, (_, k) => q.route.quote(k ? (amount * BigInt(k)) / BigInt(PARTS) : tiny || 1n)));
  let partReply = await quoteAll(heads[0]!.url, block, partCalls, STEP_MS.parts);
  if (heads[1] && partReply.some((d) => d === undefined)) {
    const spare = await quoteAll(heads[1].url, block, partCalls, STEP_MS.spare);
    partReply = partReply.map((d, i) => (d === undefined ? spare[i] : d));
  }
  const partOf = (i: number, k: number): { out: bigint; gas: bigint } | null => { const d = partReply[i * PARTS + k]; return d ? leaders[i]!.route.read(d) : null; };
  const plan = bestPlan(ranked, leaders.map((q, i) => Array.from({ length: PARTS + 1 }, (_, k) => (k === PARTS ? { out: q.out, gas: q.gas } : k ? partOf(i, k) : null))), gasCost);
  // Fewer than four significant digits in the small quote would turn rounding into a price impact.
  const small = tiny > 0n ? partOf(leaders.findIndex((q) => q.route === plan.legs[0]!.route), 0) : null;
  const impact = small && small.out >= 10_000n ? Math.max(0, 100 * (1 - Number(plan.out) / Number(amount) / (Number(small.out) / Number(tiny)))) : null;

  const outText = units(plan.out, buy.decimals);
  const price = Number(outText) / Number(ask.amount);
  const cost = num > 0n ? units(gasCost(plan.gas), buy.decimals) : null;
  const others = ranked.filter((q) => !plan.legs.some((l) => l.route === q.route)).slice(0, 4);
  const behind = (out: bigint): number => Number((100 * (1 - Number(out) / Number(plan.out))).toFixed(4));
  const way = plan.legs.length === 1 ? `through ${describe(plan.legs[0]!.route)}` : plan.legs.map((l) => `${l.share}% through ${describe(l.route)}`).join(", ").replace(/, (?=[^,]*$)/, " and ");
  const parts = [
    ...(ask.notQuoted ? [`Receiving exactly ${ask.notQuoted} cannot be quoted here, so this is the sale of the amount sent instead.`] : []),
    `The best route found for selling ${trade} on ${ask.chain[0]!.toUpperCase()}${ask.chain.slice(1)} is ${way}, returning ${grouped(outText)} ${shown(ask.to)} before gas${cost !== null && plan.net > 0n && /\b(?:after|net\s+of|including|minus|less)\s+(?:the\s+)?(?:gas|fees|network)\b/i.test(question) ? ` and ${grouped(units(plan.net, buy.decimals))} ${shown(ask.to)} after it${ask.chain === "ethereum" ? "" : " (the L1 data fee is not in it)"}` : ""}.`,
    `That is ${price.toPrecision(7)} ${shown(ask.to)} per ${shown(ask.from)}${impact === null ? "" : `, ${impact.toFixed(3)}% below the rate for a trade a thousandth the size`}.`,
    ...(impact !== null && impact >= 3 ? ["The price impact is large: smaller trades spread over time, or a venue outside this table, may do better."] : []),
    cost === null ? `Gas is about ${plan.gas} units.` : `Gas is about ${plan.gas} units, roughly ${grouped(cost)} ${shown(ask.to)} at the current base fee${ask.chain === "ethereum" ? "" : ", before the L1 data fee"}.`,
    ...(others[0] ? [`Next best single route: ${describe(others[0].route)}, ${behind(others[0].out).toFixed(3)}% less before gas.`] : []),
    ...(ask.amountStated ? [] : [`No amount was named, so 1 ${shown(ask.from)} was quoted.`]),
    `Best of ${quotes.length} routes the venues' own contracts quoted at block ${at.number}${agree ? ", with two RPC providers giving the same result" : agree === null ? ", from one RPC provider" : ""}; market makers and venues outside this list were not asked, and the quote moves with the next block.`,
    ...(unread ? [`${unread} more route${unread === 1 ? "" : "s"} could not be read, so a better one may exist.`] : []),
    ...(agree === false ? ["The two RPC providers did not return the same quotes at that block, so check before trading."] : []),
  ];
  const raw = plan.out <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(plan.out) : plan.out.toString();
  return {
    chain: ask.chain, sell_token: shown(ask.from), buy_token: shown(ask.to), amount_in: ask.amount,
    amount_out: raw, amount_out_tokens: outText, effective_price: Number(price.toPrecision(10)),
    price_impact_pct: impact === null ? null : Number(impact.toFixed(4)), gas_estimate: plan.gas.toString(), gas_cost_in_buy_token: cost,
    route: plan.legs.map((l) => ({ share_pct: l.share, venue: l.route.venue, path: l.route.path.map(shown), fee_tiers: l.route.fee_tiers, amount_out_raw: l.out.toString() })),
    alternatives: others.map((q) => ({ venue: q.route.venue, path: q.route.path.map(shown), fee_tiers: q.route.fee_tiers, amount_out_tokens: units(q.out, buy.decimals), behind_best_pct: behind(q.out) })),
    routes_quoted: quotes.length, routes_unread: unread, block_number: at.number, block_time: new Date(at.time * 1000).toISOString(), providers_agree: agree,
    verdict: agree === false ? "providers_disagree" : "route_found", confidence: agree === false ? 0.5 : agree && !unread ? 0.92 : 0.8, reason: parts.join(" "),
  };
}
