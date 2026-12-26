import { test } from "node:test";
import assert from "node:assert/strict";
import { unitAnswer } from "../src/units";
import { answerQuestion } from "../src/qa";

test("converts between units of one kind", () => {
  assert.equal(unitAnswer("Convert 3.5 kWh to MJ."), "3.5 kWh = 12.6 MJ.");
  assert.equal(unitAnswer("What is 10 km in miles?"), "10 km = 6.213711922 miles.");
  assert.equal(unitAnswer("Convert 5 kg to km"), null);
  assert.equal(unitAnswer("Convert 5 mW to W"), null);
});

test("says which of power and energy a quantity is", () => {
  assert.match(unitAnswer("Is 25 kW·h a power?")!, /^No: 25 kW·h is a measure of energy, not power/);
});

test("a conversion asked of /answer needs no source", async () => {
  const r = await answerQuestion("Convert 3.5 kWh to MJ.");
  assert.equal(r.verdict, "answered");
  assert.equal(r.method, "computed");
});

test("calories are not converted: on food they mean kilocalories", () => {
  assert.equal(unitAnswer("Convert 500 calories to kJ"), null);
  assert.equal(unitAnswer("Convert 500 kcal to kJ"), "500 kcal = 2,092 kJ.");
});
