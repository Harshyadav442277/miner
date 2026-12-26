import { test } from "node:test";
import assert from "node:assert/strict";
import { clearTickerCache, lookupCryptoPrice } from "../src/cryptoprice";

// Tickers as Bitstamp and Coinbase served them on 2026-12-26.
const book = (last: string, bid: string, ask: string, volume: string) => ({ timestamp: "1798285402", open: last, high: last, low: last, last, volume, vwap: last, bid, ask, side: "0", open_24: last, percent_change_24: "0.00", market_type: "SPOT" });
async function quote(symbol: string, bitstamp: unknown, coinbase: string) {
  const real = globalThis.fetch;
  clearTickerCache();
  globalThis.fetch = (async (u: unknown) => (String(u).includes("bitstamp.net") ? Response.json(bitstamp) : Response.json({ data: { amount: coinbase, base: symbol, currency: "USD" } }))) as typeof fetch;
  try { return await lookupCryptoPrice("", symbol); } finally { globalThis.fetch = real; clearTickerCache(); }
}

test("a delisted namesake's Coinbase figure does not replace a tight Bitstamp book without trades", async () => {
  const jup = await quote("JUP", book("0.198465", "0.195760", "0.196481", "0.00"), "0.0001444863590437691");
  assert.equal(jup.source, "Bitstamp");
  assert.ok(Math.abs(jup.price! - 0.19612) < 0.0001, String(jup.price));
});

test("a wide, untraded Bitstamp book still gives way to Coinbase", async () => {
  const apt = await quote("APT", book("0.88", "0.4441", "4", "0.00"), "0.47");
  assert.deepEqual([apt.source, apt.price], ["Coinbase", 0.47]);
});

test("a last trade outside a tight book is not the price now; one inside it is", async () => {
  const bnb = await quote("BNB", book("465.468", "465.10", "465.14", "120.5"), "465.12");
  assert.equal(bnb.price, 465.12);
  assert.match(bnb.reason, /midpoint of Bitstamp's bid and ask/);
  const eth = await quote("ETH", book("1571.02", "1571.01", "1571.02", "10838.9"), "1571.37");
  assert.equal(eth.price, 1571.02);
});
