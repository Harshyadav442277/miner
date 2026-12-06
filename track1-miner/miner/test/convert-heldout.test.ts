import { test } from "node:test";
import assert from "node:assert/strict";
import { convert, notACurrency, notAnFxQuestion, parseQuery } from "../src/currency";

// Held-out audit 2026-12-06 (docs/evidence/quality-heldout-2026-12-06): three wrong answers on /convert.

test("'how many Swiss francs is 300 Canadian dollars' converts CAD to CHF, not CHF to CAD (H062)", () => {
  const p = parseQuery("how many Swiss francs is 300 Canadian dollars");
  assert.deepEqual(p, { from: "CAD", to: "CHF", amount: 300 });
  // The same shape with other plural names.
  assert.deepEqual(parseQuery("how many Japanese yen is 50 US dollars"), { from: "USD", to: "JPY", amount: 50 });
  // Order of mention still decides everywhere else.
  assert.deepEqual(parseQuery("convert 300 Canadian dollars to Swiss francs"), { from: "CAD", to: "CHF", amount: 300 });
});

test("a unit of measurement is not a currency question: kilograms to pounds is declined (H063)", () => {
  for (const q of ["convert 10 kilograms to pounds", "how many pounds is 10 kg", "convert 5 miles to kilometres", "what is 20 celsius in fahrenheit"]) {
    assert.match(notAnFxQuestion(q) ?? "", /unit of measurement/, q);
  }
  // Real currency questions with the word "pounds" or "yen" still convert.
  for (const q of ["convert 10 pounds to dollars", "how many pounds is 100 US dollars", "convert 250 GBP to JPY", "what's the usd to inr"]) {
    assert.equal(notAnFxQuestion(q), null, q);
  }
});

test("a three-letter code that is not an ISO 4217 currency is 'unknown currency', never an outage (H064)", async () => {
  assert.equal(notACurrency("ZZZ"), true);
  assert.equal(notACurrency("USD"), false);
  assert.equal(notACurrency("INR"), false);
  const r = await convert("USD", "ZZZ", 100);
  assert.equal(r.verdict, "unknown");
  assert.equal(r.error, "unknown_currency");
  assert.match(r.reason, /ZZZ is not an ISO 4217 currency code/);
  assert.doesNotMatch(r.reason, /availability problem/);
});
