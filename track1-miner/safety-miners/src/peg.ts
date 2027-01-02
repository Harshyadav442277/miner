/** STABLECOIN_PEG_VERIFY: is a stablecoin worth what it should be now? Chainlink's feed, and what Uniswap's pools on Ethereum would really pay. */
import { decodeFunctionResult, encodeFunctionData, getAddress, parseAbi, parseUnits, type Address } from "viem";
import { CHAINS, tokenBySymbol, type Token } from "./chains.js";
import { read } from "./rpc.js";
import { BadInput, addressesIn, list } from "./text.js";

const E = CHAINS.ethereum;
interface Coin { symbol: string; name: string; feed: string | null; words: RegExp; euro?: true; note?: string }
/** Each feed's description() was read on chain on 2 January 2027 and names the coin beside it. */
export const COINS: Coin[] = [
  { symbol: "USDC", name: "USDC", feed: "0x8fFfFfd4AfB6115b954Bd326cbe7B4BA576818f6", words: /\busdc\b|\busd coin\b/i }, { symbol: "USDT", name: "USDT (Tether)", feed: "0x3E7d1eAB13ad0104d2750B8863b489D65364e32D", words: /\busdt0?\b|\btether\b|usd₮/i },
  { symbol: "DAI", name: "DAI", feed: "0xAed0c38402a5d19df6E4c03F4E2DceD6e29c1ee9", words: /\bdai\b/i }, { symbol: "USDS", name: "USDS (Sky)", feed: "0xfF30586cD0F29eD462364C7e81375FC0C71219b1", words: /\busds\b|\bsky dollar\b/i },
  { symbol: "USDE", name: "USDe (Ethena)", feed: "0xa569d910839Ae8865Da8F8e70FfFb0cBA869F961", words: /\busde\b|\bethena\b/i }, { symbol: "PYUSD", name: "PYUSD (PayPal)", feed: "0x8f1dF6D7F2db73eECE86a18b4381F4707b918FB1", words: /\bpyusd\b|\bpaypal usd\b/i },
  { symbol: "GHO", name: "GHO (Aave)", feed: "0x3f12643D3f6f874d39C2a4c9f2Cd6f2DbAC877FC", words: /\bgho\b/i }, { symbol: "CRVUSD", name: "crvUSD (Curve)", feed: "0xEEf0C605546958c1f899b6fB336C20671f9cD49F", words: /\bcrvusd\b/i },
  { symbol: "FRAX", name: "FRAX", feed: "0xB9E1E3A9feFf48998E45Fa90847ed4D467E8BcfD", words: /\bfrax\b/i }, { symbol: "TUSD", name: "TUSD (TrueUSD)", feed: "0xec746eCF986E2927Abd291a2A1716c940100f8Ba", words: /\btusd\b|\btrueusd\b/i },
  { symbol: "LUSD", name: "LUSD (Liquity)", feed: "0x3D7aE7E594f2f2091Ad8798313450130d0Aba3a0", words: /\blusd\b/i, note: "LUSD is designed to float between $1.00 and about $1.10, so a price above a dollar is not a failure of its backing" },
  { symbol: "RLUSD", name: "RLUSD (Ripple)", feed: "0x26C46B7aD0012cA71F2298ada567dC9Af14E7f2A", words: /\brlusd\b/i }, { symbol: "FDUSD", name: "FDUSD (First Digital)", feed: "0xfAA9147190c2C2cc5B8387B4f49016bDB3380572", words: /\bfdusd\b/i },
  { symbol: "USDP", name: "USDP (Paxos)", feed: "0x09023c0DA49Aaf8fc3fA3ADF34C6A7016D38D5e3", words: /\busdp\b|\bpax dollar\b/i }, { symbol: "EURC", name: "EURC (Circle)", feed: null, words: /\beurc\b|\beuro coin\b/i, euro: true },
];
const EUR_USD = getAddress("0xb49f677943BC038e9857d61E7d053CaA2C1734C1");
const abi = parseAbi(["function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)", "function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 fee, uint160 sqrtPriceLimitX96) params) returns (uint256 amountOut, uint160, uint32, uint256)"]);

export const coinIn = (text: string): Coin | null => {
  const a = addressesIn(text)[0];
  if (a) { const t = Object.values(CHAINS).flatMap((c) => c.tokens).find((x) => x.address.toLowerCase() === a.toLowerCase()); return t ? COINS.find((c) => c.symbol === t.symbol) ?? null : null; }
  return COINS.find((c) => c.words.test(text)) ?? null;
};
export type PegStatus = "on_peg" | "minor_deviation" | "depegged";
export const status = (bps: number): PegStatus => (Math.abs(bps) < 50 ? "on_peg" : Math.abs(bps) < 200 ? "minor_deviation" : "depegged");

async function feed(address: string): Promise<{ price: number; at: number } | null> {
  const out = await read(E, address as Address, encodeFunctionData({ abi, functionName: "latestRoundData" })).catch(() => null);
  if (!out) return null;
  const [, answer, , updated] = decodeFunctionResult({ abi, functionName: "latestRoundData", data: out });
  return answer > 0n ? { price: Number(answer) / 1e8, at: Number(updated) * 1000 } : null;
}
/** The best of Uniswap v3's four fee tiers for one trade, as coins received per coin paid. */
async function trade(from: Token, to: Token, coins: number): Promise<number | null> {
  const outs = await Promise.all([100, 500, 3000, 10000].map(async (fee) => {
    const data = encodeFunctionData({ abi, functionName: "quoteExactInputSingle", args: [{ tokenIn: from.address, tokenOut: to.address, amountIn: parseUnits(String(coins), from.decimals), fee, sqrtPriceLimitX96: 0n }] });
    const out = await read(E, E.v3!.quoter, data).catch(() => null);
    return out ? Number(BigInt(out.slice(0, 66))) / 10 ** to.decimals : 0;
  }));
  const best = Math.max(...outs);
  return best > 0 ? best / coins : null;
}
const r = (n: number, d: number): number => Number(n.toFixed(d));

export async function peg(text: string, chainLabel: string | null): Promise<Record<string, unknown>> {
  const coin = coinIn(text);
  if (!coin) throw new BadInput(`name one of the stablecoins read here: ${COINS.map((c) => c.symbol).join(", ")}`);
  const token = tokenBySymbol(E, coin.symbol)!, other = tokenBySymbol(E, coin.symbol === "USDC" ? "USDT" : "USDC")!;
  const [own, otherFeed, euro, sell, buy, large] = await Promise.all([
    coin.feed ? feed(coin.feed) : null, feed(COINS.find((c) => c.symbol === other.symbol)!.feed!), coin.euro ? feed(EUR_USD) : null, trade(token, other, 10_000), trade(other, token, 10_000), trade(token, other, 1_000_000),
  ]);
  const target = coin.euro ? euro?.price ?? null : 1;
  const spread = sell && buy ? 1 / buy / sell - 1 : null;
  // A pool whose round trip costs more than 0.5% is too thin to set a price.
  const pool = sell && buy && otherFeed && spread! < 0.005 ? Math.sqrt(sell / buy) * otherFeed.price : null;
  const price = pool ?? own?.price ?? null, checked = new Date().toISOString();
  if (price === null || target === null) {
    const t = `${coin.name}'s price could not be read now, so whether it holds its peg is unknown.`;
    return { answer: t, price_usd: null, deviation_bps: null, peg_status: "unknown", summary: t, outage: true };
  }
  const bps = r((price / target - 1) * 10_000, 1), s = status(bps), direction = bps < 0 ? "below" : "above", peg = coin.euro ? `one euro ($${target.toFixed(4)})` : "$1.00";
  const sources = [...(pool ? [{ source: `Uniswap v3 pools against ${other.symbol} on Ethereum, $10,000 trade, times Chainlink ${other.symbol}/USD`, price_usd: r(pool, 5), at: checked }] : []), ...(own ? [{ source: `Chainlink ${coin.symbol}/USD on Ethereum`, price_usd: r(own.price, 5), at: new Date(own.at).toISOString() }] : [])];
  const notes: string[] = [];
  if (pool && own && Math.abs(pool / own.price - 1) > 0.005) notes.push(`the two sources differ by ${r(Math.abs(pool / own.price - 1) * 10_000, 0)} bps; the pools are live, and the feed is updated only when the price moves or a day passes`);
  if (!pool && own) notes.push(`the pools read were too thin or silent, so this is Chainlink's figure of ${new Date(own.at).toISOString().slice(0, 16).replace("T", " ")} UTC`);
  if (!own && !coin.euro) notes.push("Chainlink's feed did not answer, so this rests on the pools alone");
  if (coin.note) notes.push(coin.note);
  if (chainLabel && chainLabel !== "Ethereum") notes.push(`measured on Ethereum, where the deepest pools are; a bridged copy on ${chainLabel} can trade differently`);
  const exit = pool && large && otherFeed ? r((1 - (large * otherFeed.price) / price) * 10_000, 0) : null;
  const words = { on_peg: `Yes, ${coin.name} is holding its peg`, minor_deviation: `${coin.name} is slightly off its peg`, depegged: `No, ${coin.name} is off its peg` }[s];
  const summary = `${words}: it trades at $${price.toFixed(4)}, ${Math.abs(bps)} bps (${(Math.abs(bps) / 100).toFixed(2)}%) ${Math.abs(bps) < 0.05 ? "from" : direction} ${peg}.`;
  return {
    answer: summary, price_usd: r(price, 5), deviation_bps: bps, peg_status: s, summary, stablecoin: coin.symbol, contract: token.address, peg_target_usd: target, prices: sources, cost_to_sell_1m_on_uniswap_v3_bps: exit !== null && exit < 300 ? Math.max(0, exit) : null, notes,
    thresholds: "on_peg under 50 bps, minor_deviation from 50, depegged from 200", basis: list([...(pool ? ["live pool quotes"] : []), ...(own ? ["a Chainlink feed"] : [])]),
  };
}
