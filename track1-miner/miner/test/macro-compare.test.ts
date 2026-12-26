/** A two-country question got one country's figure, and population none (production, 2026-12-25). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { comparedRegions, compareText, indicatorsAsked, type Reading } from "../src/macro";

const reading = (region: string, value: number): Reading => ({ indicator: "unemployment", region, value, unit: "%", period: "2026-10", frequency: "monthly", series: "une_rt_m", source: "Eurostat", source_url: "u" });

test("both countries are read from a comparison", () => {
  assert.deepEqual(comparedRegions("Which has higher unemployment, Germany or France?"), ["DE", "FR"]);
  assert.deepEqual(comparedRegions("Compare inflation in the US and the UK"), ["US", "GB"]);
  assert.deepEqual(comparedRegions("What is the unemployment rate in France?"), []);
  assert.deepEqual(indicatorsAsked("What is the population of Nigeria?"), ["population"]);
});

test("the comparison answers first", () => {
  assert.equal(compareText("Which has higher unemployment, Germany or France?", reading("DE", 4.1), reading("FR", 7.7)),
    "France has the higher unemployment rate: 7.7% (October 2026, Eurostat), against 4.1% (October 2026, Eurostat) in Germany.");
  assert.match(compareText("Is unemployment in Germany lower than in France?", reading("DE", 4.1), reading("FR", 7.7)), /^Yes: Germany has the lower/);
});

test("a question that asks which of two is answered with a name, not a yes or no", () => {
  assert.match(compareText("Is unemployment higher in Germany or France?", reading("DE", 4.1), reading("FR", 7.7)), /^France has the higher/);
  assert.match(compareText("Is unemployment higher in France than in Germany or not?", reading("FR", 7.7), reading("DE", 4.1)), /^Yes: France/);
});
