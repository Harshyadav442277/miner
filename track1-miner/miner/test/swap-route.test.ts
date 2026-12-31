import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeBatch, encodeBatch, routesFor, word } from "../src/swap-quotes";
import { askedSwap, baseUnits, decimalText } from "../src/swap-ask";
import { bestPlan, findRoute, units, type Quoted } from "../src/swap-route";

const V3 = "0x61ffe014ba17989e743c5f6cb21bf9697530b21e", V4 = "0x52f0e24d1c21c8a0cb1e5a5dd6198556bd9e1203", V2 = "0x7a250d5630b4cf539739df2c5dacb4c659f2488d";
type Pool = (amount: bigint, data: string, to: string) => { words: bigint[] } | null;
interface World { pool: Pool; /** An eth_call holding a call that matches runs out of gas. */ burns?: (data: string, to: string) => boolean; burnHost?: string; down?: string[]; differ?: string; head?: Record<string, number>; baseFee?: bigint }

const at = (hex: string, i: number): bigint => BigInt(`0x${hex.slice(i * 64, (i + 1) * 64)}`);
/** The calls inside a tryAggregate payload. */
function callsIn(data: string): Array<{ to: string; data: string }> {
  const h = data.slice(10);
  const n = Number(at(h, 2));
  return Array.from({ length: n }, (_, k) => {
    const p = 3 + Number(at(h, 3 + k)) / 32;
    const len = Number(at(h, p + 2)) * 2;
    return { to: `0x${h.slice(p * 64 + 24, p * 64 + 64)}`, data: h.slice((p + 3) * 64, (p + 3) * 64 + len) };
  });
}
function reply(results: Array<bigint[] | null>): string {
  let heads = "", tails = "", offset = results.length * 32;
  for (const r of results) {
    const body = word(r ? 1 : 0) + word(64) + word((r?.length ?? 0) * 32) + (r ?? []).map(word).join("");
    heads += word(offset); tails += body; offset += body.length / 2;
  }
  return `0x${word(32)}${word(results.length)}${heads}${tails}`;
}
/** The amount each venue's calldata carries. */
const amountOf = (data: string): bigint => {
  const sel = data.slice(0, 8), h = data.slice(8);
  return sel === "c6a5026a" ? at(h, 2) : sel === "aa9d21cb" ? at(h, 7) : sel === "d06ca61f" ? at(h, 0) : sel === "556d6e9f" ? at(h, 2) : at(h, 1);
};
async function chain(world: World, run: (blocks: string[]) => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  const blocks: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: { body?: string }) => {
    const host = new URL(String(input)).hostname;
    if (world.down?.includes(host)) throw new Error("down");
    const { method, params } = JSON.parse(String(init!.body)) as { method: string; params: [{ data: string }, string] };
    if (method === "eth_getBlockByNumber") return Response.json({ result: { number: `0x${(world.head?.[host] ?? 100).toString(16)}`, timestamp: "0x6b2e9515", baseFeePerGas: `0x${(world.baseFee ?? 10n ** 8n).toString(16)}` } });
    blocks.push(params[1]);
    if (world.burns && (!world.burnHost || world.burnHost === host) && callsIn(params[0].data).some((c) => world.burns!(c.data, c.to))) return Response.json({ error: { code: -32000, message: "out of gas" } });
    return Response.json({ result: reply(callsIn(params[0].data).map((c) => {
      const r = world.pool(amountOf(c.data), c.data, c.to);
      return r ? r.words.map((w, i) => (i === 0 && world.differ === host ? w + 1n : w)) : null;
    })) });
  }) as typeof fetch;
  try { await run(blocks); } finally { globalThis.fetch = real; }
}
/** Constant-product output for ether sold into a pool holding `eth` ether at 1,600. */
const cp = (n: bigint, eth: bigint): bigint => { const x = eth * 10n ** 18n, y = eth * 1600n * 10n ** 6n; return (y * n) / (x + n); };

test("calls survive a round trip through the batch encoding, and a revert is null", () => {
  const calls = [{ to: V3, data: `0xc6a5026a${word(1)}` }, { to: V2, data: "0xd06ca61f" }];
  assert.deepEqual(callsIn(encodeBatch(calls)), calls.map((c) => ({ to: c.to, data: c.data.slice(2) })));
  assert.deepEqual(decodeBatch(reply([[7n], null]), 2), [word(7), null]);
  assert.equal(decodeBatch(reply([[7n]]), 2), null, "a short reply is not a result");
  assert.equal(decodeBatch("0x", 1), null);
});

test("the ether side of a v4 pool is the native coin, sorted first", () => {
  const r = routesFor("ethereum", "USDC", "WETH").find((x) => x.venue === "Uniswap v4")!;
  const h = r.quote(5n).data.slice(10);
  assert.equal(at(h, 1), 0n);
  assert.equal(at(h, 6), 0n, "selling USDC is not zero-for-one");
  assert.equal(at(h, 7), 5n);
});

test("amounts are read exactly", () => {
  assert.equal(decimalText("250,000"), "250000");
  assert.equal(decimalText("1.5", "k"), "1500");
  assert.equal(decimalText("2.5", "million"), "2500000");
  assert.equal(decimalText("0.10"), "0.1");
  assert.equal(decimalText("1.2.3"), null);
  assert.equal(baseUnits("1.5", 6), 1500000n);
  assert.equal(baseUnits("0.0000001", 6), null);
  assert.equal(units(1573593252n, 6), "1573.593252");
  assert.equal(units(5n, 18), "0.000000000000000005");
});

test("questions are read for amount, pair and chain", () => {
  const ask = (q: string): unknown => { const r = askedSwap(q, "", "", "", "", ""); return "problem" in r ? r.code : [r.chain, r.from, r.to, r.amount]; };
  assert.deepEqual(ask("What is the best route to swap 250,000 USDC into WETH on base right now, minimising slippage?"), ["base", "USDC", "WETH", "250000"]);
  assert.deepEqual(ask("Sell exactly 1 ETH for USDC on Ethereum mainnet"), ["ethereum", "WETH", "USDC", "1"]);
  assert.deepEqual(ask("cheapest way to convert 1.5m USDC to USDT"), ["ethereum", "USDC", "USDT", "1500000"]);
  assert.deepEqual(ask("buy ETH with 5000 USDC on Arbitrum"), ["arbitrum", "USDC", "WETH", "5000"]);
  assert.deepEqual(ask("best route to swap ETH for USDC"), ["ethereum", "WETH", "USDC", "1"]);
  assert.equal(ask("best route to swap 100 SOL to USDC on Solana"), "unsupported_chain");
  assert.equal(ask("swap 5 DOGE to USDC"), "unsupported_token");
  assert.equal(ask("swap 1 ETH to WETH"), "same_token");
  assert.equal(ask("swap 0 ETH to USDC"), "invalid_amount");
  assert.equal(ask("what is the weather"), "no_pair");
  assert.deepEqual(askedSwap("", "ETH/USDC", "", "", "", ""), { chain: "ethereum", from: "WETH", to: "USDC", amount: "1", amountStated: false });
  assert.deepEqual(askedSwap("", "", "usdc", "eth", "250,000", "8453"), { chain: "base", from: "USDC", to: "WETH", amount: "250000", amountStated: true });
});

test("the best single route wins a small trade, and two providers confirm it", async () => {
  await chain({ pool: (n, _d, to) => (to === V3 && _d.startsWith("c6a5026a") ? { words: [cp(n, at(_d.slice(8), 3) === 500n ? 50_000n : 500n), 0n, 0n, 90_000n] } : null) }, async (blocks) => {
    const r = await findRoute("", "ETH/USDC");
    assert.equal(r.verdict, "route_found");
    assert.equal(r.amount_out, Number(cp(10n ** 18n, 50_000n)));
    assert.deepEqual(r.route!.map((l) => [l.venue, l.fee_tiers[0], l.share_pct]), [["Uniswap v3", "0.05%", 100]]);
    assert.equal(r.providers_agree, true);
    assert.equal(r.routes_quoted, 4);
    assert.match(r.reason, /No amount was named/);
    assert.deepEqual([...new Set(blocks)], ["0x64"], "every quote reads one block");
  });
});

test("a large trade is split across two pools when that returns more", async () => {
  const pool: Pool = (n, d, to) => (to === V3 && d.startsWith("c6a5026a") && at(d.slice(8), 3) === 500n ? { words: [cp(n, 1000n), 0n, 0n, 90_000n] }
    : to === V2 ? { words: [32n, 2n, n, cp(n, 1000n)] } : null);
  await chain({ pool }, async () => {
    const r = await findRoute("swap 400 ETH to USDC");
    assert.deepEqual(r.route!.map((l) => l.share_pct), [50, 50]);
    assert.equal(r.amount_out, Number(2n * cp(200n * 10n ** 18n, 1000n)));
    assert.ok(r.price_impact_pct! > 10);
    assert.match(r.reason, /price impact is large/);
    assert.equal(r.gas_estimate, String(90_000 + 90_000 + 60_000));
  });
});

test("gas can turn the ranking: a hop that pays cents more loses when gas is dear", async () => {
  const pool: Pool = (n, d, to) => (to !== V3 ? null : d.startsWith("cdca1753") ? { words: [cp(n, 50_000n) + 1_000_000n, 0n, 0n, 200_000n] } : { words: [cp(n, 50_000n), 0n, 0n, 90_000n] });
  await chain({ pool, baseFee: 10n ** 6n }, async () => assert.equal((await findRoute("sell 1 ETH for USDC")).route![0]!.path.length, 3));
  await chain({ pool, baseFee: 50n * 10n ** 9n }, async () => assert.equal((await findRoute("sell 1 ETH for USDC")).route![0]!.path.length, 2));
});

test("no quote anywhere is no route; no provider is an outage; a differing provider is said", async () => {
  await chain({ pool: () => null }, async () => {
    const r = await findRoute("sell 1 ETH for USDC");
    assert.deepEqual([r.verdict, r.amount_out], ["no_route", null]);
  });
  const pool: Pool = (n, _d, to) => (to === V4 ? { words: [cp(n, 5000n), 40_000n] } : null);
  await chain({ pool, down: ["ethereum-rpc.publicnode.com", "eth.drpc.org"] }, async () => {
    const r = await findRoute("sell 1 ETH for USDC");
    assert.deepEqual([r.verdict, r.error, r.amount_out], ["unknown", "upstream_unavailable", null]);
  });
  await chain({ pool, down: ["eth.drpc.org"] }, async () => {
    const r = await findRoute("sell 1 ETH for USDC");
    assert.deepEqual([r.verdict, r.providers_agree, r.confidence], ["route_found", null, 0.8]);
  });
  await chain({ pool, differ: "eth.drpc.org" }, async () => {
    const r = await findRoute("sell 1 ETH for USDC");
    assert.deepEqual([r.verdict, r.providers_agree], ["providers_disagree", false]);
  });
});

test("the lower of the two heads is read, so both providers hold the state", async () => {
  await chain({ pool: (n, _d, to) => (to === V4 ? { words: [cp(n, 5000n), 40_000n] } : null), head: { "ethereum-rpc.publicnode.com": 105, "eth.drpc.org": 103 } }, async (blocks) => {
    assert.equal((await findRoute("sell 1 ETH for USDC")).block_number, 103);
    assert.deepEqual([...new Set(blocks)], ["0x67"]);
  });
});

test("an amount in wei past a double is served as text", async () => {
  await chain({ pool: (n, d, to) => (to === V3 && d.startsWith("c6a5026a") ? { words: [n * 10n ** 9n, 0n, 0n, 90_000n] } : null) }, async () => {
    const r = await findRoute("swap 250,000 USDC into ETH");
    assert.equal(r.amount_out, "250000000000000000000");
    assert.equal(r.amount_out_tokens, "250");
  });
});

test("a pool that burns the call's gas costs its own group of quotes, and is said", async () => {
  const pool: Pool = (n, _d, to) => (to === V4 ? { words: [cp(n, 5000n), 40_000n] } : null);
  const burns = (_d: string, to: string): boolean => to === V2;
  await chain({ pool, burns }, async () => {
    const r = await findRoute("sell 1 ETH for USDC");
    assert.equal(r.verdict, "route_found");
    assert.ok(r.routes_unread! > 0 && r.routes_unread! <= 4);
    assert.equal(r.confidence, 0.8);
    assert.match(r.reason, /could not be read, so a better one may exist/);
  });
  await chain({ pool, burns, burnHost: "eth.drpc.org" }, async () => {
    const r = await findRoute("sell 1 ETH for USDC");
    assert.deepEqual([r.routes_unread, r.providers_agree], [0, true], "the other provider fills the gap");
  });
});

test("a trade is divided in eighths over any number of pools, never over two routes that share one", () => {
  const route = (venue: string, pools: string[]) => ({ venue, path: ["A", "B"], fee_tiers: ["x"], pools, quote: () => ({ to: "", data: "" }), read: () => null });
  // Each route pays 100 an eighth for its first `deep` eighths and 10 after that.
  const curve = (deep: number) => Array.from({ length: 9 }, (_, k) => (k ? { out: BigInt(100 * Math.min(k, deep) + 10 * Math.max(0, k - deep)), gas: 1n } : null));
  const quoted = (venue: string, pools: string[], c: ReturnType<typeof curve>): Quoted => ({ route: route(venue, pools), out: c[8]!.out, gas: 1n, net: c[8]!.out });
  const a = curve(4), b = curve(3), c = curve(1);
  const free = (): bigint => 0n;
  const three = bestPlan([quoted("a", ["1"], a), quoted("b", ["2"], b), quoted("c", ["3"], c)], [a, b, c], free);
  assert.deepEqual([three.out, three.legs.map((l) => [l.route.venue, l.share])], [800n, [["a", 50], ["b", 37.5], ["c", 12.5]]]);
  const shared = bestPlan([quoted("a", ["1"], a), quoted("b", ["1", "2"], b), quoted("c", ["3"], c)], [a, b, c], free);
  assert.deepEqual(shared.legs.map((l) => l.route.venue), ["a", "c"]);
  const dear = bestPlan([quoted("a", ["1"], a), quoted("b", ["2"], b)], [a, b], (gas) => gas * 1000n);
  assert.equal(dear.legs.length, 1, "a second pool that costs more gas than it gains is not used");
});

test("an amount to receive is refused, never quoted as an amount to sell", () => {
  const code = (q: string, pair = "", amount = ""): unknown => { const r = askedSwap(q, pair, "", "", amount, ""); return "problem" in r ? r.code : [r.from, r.to, r.amount]; };
  for (const [q, pair, amount] of [["How can I buy precisely 3 WBTC with USDT?", "", ""], ["Buy 40 LINK for DAI", "", ""], ["I need 1,500 DAI and hold ETH", "ETH/DAI", ""], ["swap USDT for exactly 3 WBTC", "", ""],
    ["Convert my DAI into 7k USDC", "DAI/USDC", ""], ["How much DAI would I need to end up with 12 AAVE?", "DAI/AAVE", ""], ["How much USDT does 3 WBTC cost?", "USDT/WBTC", ""], ["", "USDT/WBTC", "3 WBTC"],
    ["buy 3 WBTC with USDT", "USDT/WBTC", "3"]] as const) assert.equal(code(q, pair, amount), "exact_output_unsupported", q || amount);
  assert.match((askedSwap("Buy 40 LINK for DAI", "", "", "", "", "") as { problem: string }).problem, /^An exact amount to receive \(40 LINK\) cannot be quoted here/);
  assert.deepEqual(code("Buy LINK with 900 USDC"), ["USDC", "LINK", "900"]);
  assert.deepEqual(code("I want to swap 3 WBTC for USDT"), ["WBTC", "USDT", "3"]);
  assert.deepEqual(code("What do I get for 12 AAVE?", "AAVE/USDC"), ["AAVE", "USDC", "12"]);
  assert.deepEqual(code("How much USDC will I receive for 3 WBTC?", "WBTC/USDC"), ["WBTC", "USDC", "3"]);
  assert.deepEqual(code("Get the best route for 900 USDC into LINK"), ["USDC", "LINK", "900"]);
  assert.deepEqual(code("", "WBTC/USDC", "3 WBTC"), ["WBTC", "USDC", "3"]);
});

test("an exact amount to receive beside another amount to sell is said, not silently dropped", () => {
  const ask = askedSwap("I need to buy exactly 5000 USDC with WETH", "WETH/USDC", "", "", "1", "ethereum");
  assert.equal("problem" in ask ? null : ask.notQuoted, "5000 USDC");
  const plain = askedSwap("swap 1 ETH for USDC", "ETH/USDC", "", "", "1", "ethereum");
  assert.equal("problem" in plain ? "" : plain.notQuoted, undefined);
});
