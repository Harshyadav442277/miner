/** Price questions as asked of production on 2026-12-08 (docs/evidence/websearch-price-2026-12-08/). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { clearTickerCache, lookupCryptoPrice } from "../src/cryptoprice";
import { scoredFields } from "../src/intent-fields";

const NOW = new Date("2026-12-08T02:00:00Z");
const PRICES: Record<string, number> = { btcusd: 46_000, ethusd: 1_400, trxusd: 0.26, xlmusd: 0.12, shibusd: 0.0000033, solusd: 59 };

/** Bitstamp lists the pairs above, answers every other with its all-tickers array; Coinbase lists TON only. */
async function ask(question: string, symbol = "") {
  const real = globalThis.fetch;
  clearTickerCache();
  globalThis.fetch = (async (u: string | URL | Request) => {
    const url = String(u);
    const day = url.match(/\/ohlc\/([a-z0-9]+)\/\?.*start=(\d+)/);
    if (day) return new Response(JSON.stringify({ data: { ohlc: [{ timestamp: day[2], open: "100.5", close: "101.5" }] } }));
    const pair = url.match(/\/ticker\/([a-z0-9]+)\//)?.[1];
    if (pair) return new Response(JSON.stringify(PRICES[pair] ? { last: String(PRICES[pair]), timestamp: String(NOW.getTime() / 1000), bid: String(PRICES[pair]), ask: String(PRICES[pair]), volume: "10" } : []));
    if (url.includes("/prices/TON-USD/")) return new Response(JSON.stringify({ data: { amount: "0.78", base: "TON", currency: "USD" } }));
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  try {
    return await lookupCryptoPrice(question, symbol, NOW);
  } finally {
    globalThis.fetch = real;
  }
}
const usd = (r: Record<string, unknown>) => scoredFields("/crypto-price", r).price_usd;

test("a question about another time is not answered with today's price", async () => {
  for (const q of ["What was the price of bitcoin in 2020?", "BTC price last week", "What is the all-time high of Bitcoin?",
    "What will the price of bitcoin be next month?", "bitcoin price prediction", "ETH price tomorrow"]) {
    const r = await ask(q);
    assert.equal(r.verdict, "unknown", q);
    assert.equal(r.price, undefined, q);
    assert.ok(usd({ ...r }) === null || usd({ ...r }) === undefined, q);
  }
});

test("a question that asks for the price now is still answered", async () => {
  for (const q of ["What is the current price of Bitcoin (BTC) in USD?", "BTC price now, after it fell last week", "Should I invest in bitcoin?",
    "Will you tell me the price of BTC?", "What is the BTC price today?"]) {
    assert.equal((await ask(q)).price, 46_000, q);
  }
});

test("a day named without a year or counted back is that day", async () => {
  assert.equal((await ask("What was ETH worth on March 5?")).date, "2026-03-05");
  assert.equal((await ask("What was ETH worth on December 25?")).date, "2025-12-25", "the latest one already past");
  assert.equal((await ask("BTC price 3 days ago")).date, "2026-12-05");
  assert.equal((await ask("BTC price a year ago")).date, "2025-12-08");
});

test("a dated price serves that day's close as price_usd", async () => {
  const r = await ask("What was the price of ETH on 2025-01-01?");
  assert.equal(r.verdict, "historical_price");
  assert.equal(r.price, 101.5);
  assert.equal(usd({ ...r }), 101.5);
});

test("a coin asked for by name is the ticker the venues file it under", async () => {
  for (const [q, symbol] of [["What is the current price of Tron?", "TRX"], ["How much is Stellar worth right now?", "XLM"],
    ["What is Toncoin trading at?", "TON"], ["What is the price of Shiba Inu?", "SHIB"]] as const) {
    const r = await ask(q);
    assert.equal(r.symbol, symbol, q);
    assert.equal(r.verdict, "price", q);
  }
  assert.equal((await ask("", "shiba-inu")).symbol, "SHIB");
  assert.equal((await ask("price of ETH on Polygon")).symbol, "ETH", "a chain named after the asset is not the asset");
});

test("a pair symbol is priced by its base only when the whole is no ticker", async () => {
  for (const [pair, base, price] of [["ETHUSDT", "ETH", 1_400], ["SOLUSD", "SOL", 59]] as const) {
    const r = await ask("", pair);
    assert.equal(r.symbol, base, pair);
    assert.equal(r.price, price, pair);
    assert.match(r.reason, new RegExp(pair), "says how the symbol was read");
  }
  assert.equal((await ask("", "ZZZUSD")).verdict, "not_found", "an unlisted base is not guessed at");
});

test("an amount is valued, and the unit price stays the price", async () => {
  const r = await ask("How much is 2.5 BTC worth in USD?");
  assert.equal(r.price, 46_000);
  assert.equal(r.amount, 2.5);
  assert.equal(r.value, 115_000);
  assert.match(r.reason, /^2\.5 BTC is worth about \$115,000\.00 USD/);
  const sat = await ask("How much is 1000 satoshis worth?");
  assert.equal(sat.amount, 0.00001);
  assert.equal((await ask("price of 1 ETH")).amount, undefined);
  assert.equal((await ask("What is the 2026 BTC price right now?")).amount, undefined, "a year is not an amount");
});

test("a market capitalisation question is told this is a price", async () => {
  assert.match((await ask("What is the market cap of Ethereum?")).reason, /^This is a price, not a market capitalisation/);
});

test("the phrasings that name no coin still name none", async () => {
  for (const q of ["crypto price check", "Is it a good time to link my wallet?", "Is it near the top?", "How is the market optimism?"]) {
    assert.equal((await ask(q)).error, "no_subject", q);
  }
});

test("a combined price and market cap request leads with the available quote", async () => {
  const r = await ask("What is the current spot price of Bitcoin in USD and its 24-hour market capitalization?");
  assert.match(r.reason, /^BTC is .*46,000.*market cap unavailable\./);
});
