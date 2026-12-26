/** Yes-or-no and multi-currency conversions, and a coin written in words (production, 2026-12-25). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { convertExtras, moneyComparison, plainAmounts, severalTargets } from "../src/convert-extras";
import { parseQuery, type CurrencyResult } from "../src/currency";

test("a coin in words with half a unit is read", () => {
  assert.deepEqual(parseQuery(plainAmounts("How much is half a bitcoin in dollars?")), { from: "BTC", to: "USD", amount: 0.5 });
});

const RATES: Record<string, number> = { "USD:EUR": 0.935, "GBP:INR": 118.673, "GBP:USD": 1.27 };
const fake = async (from: string, to: string, amount: number | null): Promise<CurrencyResult> => {
  const rate = RATES[`${from}:${to}`]!;
  return { from, to, amount, rate, converted: amount === null ? null : amount * rate, kind: "ecb_reference", as_of: "2026-12-24", verdict: "converted", confidence: 0.95,
    reason: `x. This is the European Central Bank reference rate.` };
};

test("yes or no leads, and every target is converted", async () => {
  assert.ok(moneyComparison("Is 100 dollars more than 100 euros?"));
  const c = await convertExtras("Is 100 dollars more than 100 euros?", "USD", 100, fake);
  assert.match(c!.reason, /^No: 100(?:\.00)? USD is 93\.50 EUR, less than 100(?:\.00)? EUR\./);
  assert.deepEqual(severalTargets("Convert 1,000 pounds sterling to rupees and dollars"), ["INR", "USD"]);
  const m = await convertExtras("Convert 1,000 pounds sterling to rupees and dollars", "GBP", 1000, fake);
  assert.match(m!.reason, /^1,000(?:\.00)? GBP is 118,673\.00 INR and 1,270\.00 USD\. This is the European Central Bank/);
  assert.equal(await convertExtras("Convert 100 USD to EUR", "USD", 100, fake), null);
});
