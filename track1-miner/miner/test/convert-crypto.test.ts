import { test } from "node:test";
import assert from "node:assert/strict";
import { convertCrypto, isCrypto } from "../src/convert-crypto";
import { amountText } from "../src/currency";
import { clearTickerCache } from "../src/cryptoprice";

// G423, 2026-12-05 audit: "1 BTC to USD" read 50,158 from Frankfurter's blended daily rate while Bitstamp quoted 44,691
// (12% off), under the line "from central banks and official sources"; and 1 USD was "0.00 BTC".

const TICKER = { timestamp: "1796465792", last: "44691.46", bid: "44690.18", ask: "44690.19", volume: "9102.09", open: "45438.51", high: "52750", low: "41666", vwap: "47119.07" };

test("a cryptocurrency is recognised by its own symbol, not as a fiat code", () => {
  assert.equal(isCrypto("BTC"), true);
  assert.equal(isCrypto("ETH"), true);
  assert.equal(isCrypto("USD"), false);
  assert.equal(isCrypto("EUR"), false);
  assert.equal(isCrypto(null), false);
});

test("small amounts keep their digits", () => {
  assert.equal(amountText(0.0000223), "0.0000223");
  assert.equal(amountText(0.00001994), "0.00001994");
  assert.equal(amountText(44691.456), "44,691.46");
  assert.equal(amountText(108.01), "108.01");
  assert.equal(amountText(0), "0.00");
});

test("BTC to USD and USD to BTC come from the exchange quote, and say so", async (t) => {
  clearTickerCache();
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; clearTickerCache(); });
  globalThis.fetch = (async (url: string) => {
    if (String(url).includes("bitstamp.net/api/v2/ticker/btcusd")) return Response.json(TICKER);
    throw new Error(`unexpected ${url}`);
  }) as typeof globalThis.fetch;
  const up = await convertCrypto("BTC", "USD", 2);
  assert.equal(up?.verdict, "converted");
  assert.equal(up?.kind, "crypto_spot");
  assert.equal(up?.converted, 89_382.92);
  assert.match(up?.reason ?? "", /^2\.00 BTC is 89,382\.92 USD at a rate of 1 BTC = 44,691\.46 USD/);
  assert.match(up?.reason ?? "", /live Bitstamp BTC\/USD market quote/);
  assert.doesNotMatch(up?.reason ?? "", /central banks/);
  const down = await convertCrypto("USD", "BTC", 1);
  assert.match(down?.reason ?? "", /^1\.00 USD is 0\.00002238 BTC at a rate of 1 USD = 0\.00002238 BTC/);
  assert.equal(await convertCrypto("USD", "EUR", 1), null, "fiat to fiat is the ECB's");
});

test("a historical crypto rate is read in dollars only", async () => {
  const r = await convertCrypto("BTC", "EUR", 1, "2025-12-31");
  assert.equal(r?.verdict, "unknown");
  assert.equal(r?.error, "historical_unavailable");
});
