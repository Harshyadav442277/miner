import { test } from "node:test";
import assert from "node:assert/strict";
import { clearTickerCache, lookupCryptoPrice } from "../src/cryptoprice";
import { misspeltCoin } from "../src/crypto-ask";

// Production, 2026-12-26: WBNB and "etherium" were unlisted, a token's contract address named no coin, and a price asked
// in BTC or EUR left `price_usd` null.

const PRICES: Record<string, string> = { btcusd: "50000", ethusd: "1600", solusd: "60", bnbusd: "470", etheur: "1470", usdcusd: "1" };
const book = (last: string) => ({ timestamp: "1798285402", last, volume: "100", bid: last, ask: last, percent_change_24: "0.00" });
async function ask(question: string, symbol = "") {
  const real = globalThis.fetch;
  clearTickerCache();
  globalThis.fetch = (async (u: unknown) => {
    const pair = String(u).match(/bitstamp\.net\/api\/v2\/ticker\/([a-z0-9]+)\//)?.[1];
    if (pair) return Response.json(PRICES[pair] ? book(PRICES[pair]) : []);
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  try { return await lookupCryptoPrice(question, symbol); } finally { globalThis.fetch = real; clearTickerCache(); }
}

test("a wrapped native coin is priced as the coin it wraps, and says so", async () => {
  for (const r of [await ask("", "WBNB"), await ask("What is the current price of Wrapped BNB?")]) {
    assert.deepEqual([r.symbol, r.verdict, r.price], ["WBNB", "price", 470]);
    assert.match(r.reason, /^WBNB \(BNB, wrapped one for one\) is /, "the first sentence says whose price it is");
    assert.match(r.reason, /wrapped one for one/);
  }
});

test("a likely slip in a long coin name is suggested and never priced, since other coins are one letter away", async () => {
  for (const name of ["etherium", "BitcoinZ", "Bitcoin2", "Bitcorn", "Dogecoin2"]) {
    const r = await ask("", name);
    assert.deepEqual([r.verdict, r.price], ["not_found", undefined], name);
    assert.match(r.reason, /^\S+ is not listed by the exchanges read here, so no price is given; if (?:Ethereum|Bitcoin|Dogecoin) \([A-Z]+\) was meant/, name);
  }
  assert.equal(misspeltCoin("Aether"), null);
});

test("a known token's contract address names the coin", async () => {
  const r = await ask("price of 0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48");
  assert.deepEqual([r.symbol, r.price], ["USDC", 1]);
});

test("a price asked in another currency still states the dollar price", async () => {
  const cross = await ask("price of SOL in BTC");
  assert.deepEqual([cross.quote, cross.usd_price], ["BTC", 60]);
  const direct = await ask("price of ETH in EUR");
  assert.deepEqual([direct.price, direct.usd_price], [1470, 1600]);
});
