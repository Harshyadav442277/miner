/** Can a token be sold again? A fresh address buys it and sells it, block after block, inside one simulation. Nothing is sent. */
import { encodeFunctionData, encodePacked, parseAbi, type Address, type Hex } from "viem";
import { type Chain } from "./chains.js";
import { revertReason, rpc, simulate, type SimCall, type SimLog, type SimResult } from "./rpc.js";

const abi = parseAbi([
  "function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[])",
  "function swapExactETHForTokensSupportingFeeOnTransferTokens(uint256 amountOutMin, address[] path, address to, uint256 deadline) payable",
  "function swapExactTokensForTokensSupportingFeeOnTransferTokens(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline)",
  "function exactInput((bytes path, address recipient, uint256 amountIn, uint256 amountOutMinimum) params) payable returns (uint256)",
  "function balanceOf(address) view returns (uint256)", "function approve(address, uint256) returns (bool)", "function transfer(address, uint256) returns (bool)",
]);
const FAR = 99_999_999_999n;
const ether = 10n ** 18n;
const trader = (i: number): Address => `0x7eade700000000000000000000000000000000${(i + 16).toString(16)}` as Address;
const FRIEND: Address = "0x7eade7000000000000000000000000000000ffff";

interface Venue { name: string; router: Address; quote: ((n: bigint, selling?: boolean) => Hex) | null; buy: (n: bigint, me: Address) => Hex; sell: (n: bigint, me: Address) => Hex }
function venues(chain: Chain, token: Address): Venue[] {
  const W = chain.wrapped, usdc = chain.tokens.find((t) => t.symbol === "USDC")!.address, dollar = chain.tokens.find((t) => t.symbol === (chain.name === "bsc" ? "USDT" : "USDC"))!;
  const paths: Array<[string, Address[]]> = [["", [W, token]], ...(token.toLowerCase() === dollar.address.toLowerCase() ? [] : [[` through ${dollar.symbol}`, [W, dollar.address, token]] as [string, Address[]]])];
  const out: Venue[] = chain.v2Routers.flatMap((v) => paths.map(([note, path]): Venue => ({
    name: v.name + note, router: v.address,
    quote: (n, selling) => encodeFunctionData({ abi, functionName: "getAmountsOut", args: [n, selling ? [...path].reverse() : path] }),
    buy: (_n, me) => encodeFunctionData({ abi, functionName: "swapExactETHForTokensSupportingFeeOnTransferTokens", args: [0n, path, me, FAR] }),
    sell: (n, me) => encodeFunctionData({ abi, functionName: "swapExactTokensForTokensSupportingFeeOnTransferTokens", args: [n, 0n, [...path].reverse(), me, FAR] }),
  })));
  if (!chain.v3) return out;
  const router = chain.v3.router;
  const through = (hops: Array<Address | number>): Hex => encodePacked(hops.map((h) => (typeof h === "number" ? "uint24" : "address")), hops as any);
  const add = (name: string, path: Array<Address | number>): void => {
    const go = (p: Hex) => (n: bigint, me: Address): Hex => encodeFunctionData({ abi, functionName: "exactInput", args: [{ path: p, recipient: me, amountIn: n, amountOutMinimum: 0n }] });
    out.push({ name, router, quote: null, buy: go(through(path)), sell: go(through([...path].reverse())) });
  };
  for (const fee of [500, 3000, 10000]) add(`Uniswap v3 (${fee / 10_000}%)`, [W, fee, token]);
  if (token.toLowerCase() !== usdc.toLowerCase()) for (const fee of [100, 500, 3000, 10000]) add(`Uniswap v3 through USDC (${fee / 10_000}%)`, [W, 500, usdc, fee, token]);
  return out;
}

export interface Trade { venue: string; canSell: boolean; buyTax: number | null; sellTax: number | null; roundTrip: number | null; reason: string | null; canTransfer: boolean | null }
const num = (r: SimResult | undefined): bigint => (r?.ok && r.returnData.length >= 66 ? BigInt(r.returnData.slice(0, 66)) : 0n);
const last = (r: SimResult | undefined): bigint | null => (r?.ok && r.returnData.length >= 194 ? BigInt(`0x${r.returnData.slice(-64)}`) : null);
const tax = (expected: bigint | null, got: bigint): number | null => (expected && expected > 0n ? Math.max(0, Math.round((1 - Number((got * 100_000n) / expected) / 100_000) * 1_000) / 10) : null);

/** Null when no venue read here sells the token. */
export async function tryTrade(chain: Chain, token: Address): Promise<Trade | null> {
  const spend = chain.native === "POL" ? 50n * ether : ether / 20n, all = venues(chain, token);
  const balance = (who: Address, of: Address = token): SimCall => ({ from: who, to: of, data: encodeFunctionData({ abi, functionName: "balanceOf", args: [who] }) });
  const funds = Object.fromEntries(all.map((_, i) => [trader(i), 1_000n * ether]));
  const first = await simulate(chain, [all.flatMap((v, i) => [
    v.quote ? { from: trader(i), to: v.router, data: v.quote(spend) } : balance(trader(i)), { from: trader(i), to: v.router, data: v.buy(spend, trader(i)), value: spend }, balance(trader(i)),
  ])], funds);
  const rows = all.map((v, i) => ({ v, i, quote: v.quote ? last(first.results[0]![i * 3]) : null, got: num(first.results[0]![i * 3 + 2]) })).filter((x) => x.got > 0n).sort((x, y) => (y.got > x.got ? 1 : -1));
  const best = rows[0];
  if (!best) return null;
  // A taxed token cannot be sold through v3, whose pools refuse short payments, so a v2 pool is tried as well when there is one.
  const tries = [best, ...rows.filter((x) => x !== best && x.v.quote).slice(0, 1)];
  let result: Trade | null = null;
  for (const t of tries) {
    const me = trader(t.i);
    const { results } = await simulate(chain, [
      [{ from: me, to: t.v.router, data: t.v.buy(spend, me), value: spend }], [{ from: me, to: token, data: encodeFunctionData({ abi, functionName: "approve", args: [t.v.router, t.got] }) }],
      [t.v.quote ? { from: me, to: t.v.router, data: t.v.quote(t.got, true) } : balance(me), { from: me, to: t.v.router, data: t.v.sell(t.got, me) }, balance(me, chain.wrapped)],
    ], { [me]: 1_000n * ether });
    const sale = results[2]![1]!, back = num(results[2]![2]), expected = t.v.quote ? last(results[2]![0]) : null;
    if (sale.ok && back > 0n) return { venue: t.v.name, canSell: true, buyTax: tax(t.quote, t.got), sellTax: tax(expected, back), roundTrip: Math.round((1 - Number((back * 100_000n) / spend) / 100_000) * 1_000) / 10, reason: null, canTransfer: true };
    result ??= { venue: t.v.name, canSell: false, buyTax: tax(t.quote, t.got), sellTax: null, roundTrip: null, reason: sale.ok ? "the sale returned nothing" : revertReason(sale.errorData, sale.error), canTransfer: null };
  }
  const me = trader(best.i);
  const moved = await simulate(chain, [[{ from: me, to: best.v.router, data: best.v.buy(spend, me), value: spend }], [{ from: me, to: token, data: encodeFunctionData({ abi, functionName: "transfer", args: [FRIEND, best.got] }) }]], { [me]: 1_000n * ether });
  return { ...result!, canTransfer: moved.results[1]![0]!.ok };
}

const TRANSFER: Hex = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
/** Where no pool was found: can recent recipients of the token still move it? Counts of those who could and could not; null when none was found. */
export async function holdersMove(chain: Chain, token: Address): Promise<{ could: number; couldNot: number; reason: string | null } | null> {
  const head = Number(await rpc<Hex>(chain.rpcs, "eth_blockNumber", []));
  for (const span of [1_000, 9_000]) {
    const logs = await rpc<SimLog[]>(chain.rpcs, "eth_getLogs", [{ address: token, topics: [TRANSFER], fromBlock: `0x${(head - span).toString(16)}`, toBlock: `0x${head.toString(16)}` }], 5_000).catch(() => null);
    const holders = [...new Set((logs ?? []).slice(-60).map((l) => l.topics[2]).filter((t): t is Hex => !!t && !/^0x0+$/.test(t)).map((t) => `0x${t.slice(26)}` as Address))].slice(-8);
    if (!holders.length) continue;
    const held = (await simulate(chain, [holders.map((h) => ({ from: h, to: token, data: encodeFunctionData({ abi, functionName: "balanceOf", args: [h] }) }))])).results[0]!.map(num);
    const live = holders.map((h, i) => ({ h, n: held[i]! })).filter((x) => x.n > 0n);
    if (!live.length) continue;
    const moves = (await simulate(chain, [live.map(({ h, n }) => ({ from: h, to: token, data: encodeFunctionData({ abi, functionName: "transfer", args: [FRIEND, n > 1n ? n / 2n : n] }) }))])).results[0]!;
    const failed = moves.filter((m) => !m.ok);
    return { could: moves.length - failed.length, couldNot: failed.length, reason: failed[0] ? revertReason(failed[0].errorData, failed[0].error) : null };
  }
  return null;
}
