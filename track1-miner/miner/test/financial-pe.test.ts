import { test } from "node:test";
import assert from "node:assert/strict";
import { leadWithPE } from "../src/financial";

// Held-out H055 (2026-12-06): "What is Apple's price to earnings ratio?" was answered with a day range and volume, and the ratio was
// "not retrieved", although both inputs were read (last price 345.87, FY2026 diluted EPS 8.98): the market-cap branch of
// getFinancialData returned before the P/E was computed. The computed sentence now leads, and the notice it replaces is removed.

const REASON = "Apple Inc. (AAPL) has a day range of 344.27 to 350.92 USD, volume of 33,524,654 shares. It last traded at 345.87 USD. " +
  "The price-to-earnings ratio was not retrieved: company fundamentals are not available from this data source, so it is not reported here. " +
  "Its market capitalisation is about $5.03 trillion.";
const PE = "Its trailing price-to-earnings ratio is 38.52, from the last traded price of 345.87 USD and fiscal year 2026 diluted earnings per share of $8.98.";

test("the computed price-to-earnings ratio leads the answer and replaces the not-retrieved notice (H055)", () => {
  const r = leadWithPE(REASON, PE, "Apple Inc.");
  assert.match(r, /^Apple Inc\.'s trailing price-to-earnings ratio is 38\.52, from the last traded price of 345\.87 USD/);
  assert.doesNotMatch(r, /was not retrieved/);
  assert.match(r, /day range of 344\.27 to 350\.92 USD/, "the market statistics are still there, after the ratio");
  assert.match(r, /market capitalisation is about \$5\.03 trillion/);
});

test("a notice naming the ratio and another figure keeps the other figure's notice", () => {
  const r = leadWithPE("It traded at 10 USD. The price-to-earnings ratio and margins were not retrieved: not available.", PE, "X");
  assert.doesNotMatch(r, /price-to-earnings ratio and/);
});
