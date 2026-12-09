import { test } from "node:test";
import assert from "node:assert/strict";
import { clearTickerCache, lookupCryptoPrice, quoteCurrency } from "../src/cryptoprice";

// Production 2026-12-08 (docs/evidence/four-routes-2026-12-08): the question asked was not the question answered. "in Indian
// rupees" was priced in dollars, two coins got one price, "now and next week" got none, and $500, today's move and TRUMP were lost.

const tick = (last: string, o: Record<string, string> = {}): Record<string, string> =>
  ({ timestamp: "1796709000", open: last, high: last, low: last, last, volume: "1000", vwap: last, bid: last, ask: last, side: "0",
    open_24: last, percent_change_24: "0.00", market_type: "SPOT", ...o });

const BOOK: Record<string, Record<string, string>> = {
  btcusd: tick("47500"), ethusd: tick("1450"), solusd: tick("60"), dogeusd: tick("0.0485", { percent_change_24: "-2.10" }),
  usdcusd: tick("0.9999"), trumpusd: tick("3.21"),
  // BNB's last trade is old: the market has moved above it.
  bnbusd: tick("449.50", { bid: "451.90", ask: "452.10" }),
  xrpusd: tick("1.2000", { bid: "1.2001", ask: "1.2003" }),
};

function serve(t: { after(f: () => void): void }): void {
  clearTickerCache();
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: unknown) => {
    const pair = String(input).match(/\/ticker\/([a-z0-9]+)\//)?.[1];
    return pair && BOOK[pair] ? Response.json(BOOK[pair]) : new Response("", { status: 404 });
  }) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
}

const first = (s: string): string => s.split(/(?<=\.)\s+(?=[A-Z])/)[0]!;

test("a quote currency is read with its country before it", () => {
  assert.equal(quoteCurrency("What is one bitcoin worth in Indian rupees?"), "INR");
  assert.equal(quoteCurrency("ETH price in Canadian dollars"), "CAD");
  assert.equal(quoteCurrency("BTC in Japanese yen"), "JPY");
  assert.equal(quoteCurrency("BTC price in US dollars"), "USD");
});

test("two coins asked together are both priced in the opening sentence", async (t) => {
  serve(t);
  for (const q of ["Compare BTC and ETH prices right now BTC", "ETH and SOL"]) {
    const r = await lookupCryptoPrice(q);
    assert.equal(r.verdict, "price", q);
    const [a, b] = q === "ETH and SOL" ? [/\$1,450/, /\$60/] : [/\$47,500/, /\$1,450/];
    assert.match(first(r.reason), a, q);
    assert.match(first(r.reason), b, q);
  }
});

test("a price now with a forecast gets the price, and the forecast is declined", async (t) => {
  serve(t);
  const r = await lookupCryptoPrice("What is SOL trading at, and where do you think it will be next week? SOL");
  assert.equal(r.verdict, "price");
  assert.equal(r.price, 60);
  assert.match(r.reason, /No forecast is made/);
});

test("a sum of money is turned into an amount of the coin", async (t) => {
  serve(t);
  const r = await lookupCryptoPrice("How much ETH can I buy with $500? ETH");
  assert.match(first(r.reason), /^\$500 buys about 0\.3448 ETH/);
  assert.equal(r.price, 1450);
});

test("today's move is stated when it is what was asked", async (t) => {
  serve(t);
  const r = await lookupCryptoPrice("Has dogecoin gone up or down today? DOGE");
  assert.match(first(r.reason), /down 2\.10% over the past 24 hours/);
});

test("a peg question opens with the distance from the peg", async (t) => {
  serve(t);
  const r = await lookupCryptoPrice("Is USDC still pegged? USDC");
  assert.match(first(r.reason), /0\.01% from its \$1\.00 peg/);
});

test("a ticker written as a coin's name is priced", async (t) => {
  serve(t);
  const r = await lookupCryptoPrice("What is the TRUMP coin worth?");
  assert.equal(r.price, 3.21);
});

test("a last trade left behind by the market is not quoted as the price", async (t) => {
  serve(t);
  const stale = await lookupCryptoPrice("BNB");
  assert.equal(stale.price, 452);
  assert.match(stale.reason, /midpoint/);
  assert.doesNotMatch(stale.reason, /the last Bitstamp trade/);
  const fresh = await lookupCryptoPrice("XRP");
  assert.equal(fresh.price, 1.2, "a trade a basis point outside a tight book is still the price");
});

test("a symbol that is not recognised is named as sent, not called missing", async () => {
  // Production 2026-12-09: symbol=FAKECOINXYZ was answered "No cryptocurrency was named in this request".
  const r = await lookupCryptoPrice("FAKECOINXYZ");
  assert.equal(r.verdict, "unknown");
  assert.equal(r.price ?? null, null);
  assert.doesNotMatch(r.reason, /No cryptocurrency was named/);
  assert.match(r.reason, /"FAKECOINXYZ" is not a cryptocurrency this route recognises/);
  assert.match((await lookupCryptoPrice("")).reason, /No cryptocurrency was named/);
});
