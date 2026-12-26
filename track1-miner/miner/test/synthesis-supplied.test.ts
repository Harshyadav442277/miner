import { test } from "node:test";
import assert from "node:assert/strict";
import { suppliedSynthesis } from "../src/synthesis-supplied";

test("results stated in the request are combined, not searched for", () => {
  const t = suppliedSynthesis("Research synthesis on 2026-12-20: Three studies of a tutoring programme report effect sizes +0.31, +0.27 and +0.35 standard deviations, all statistically significant. Synthesise: does the evidence support a positive effect? Answer yes or no and give the mean effect size.")!;
  assert.equal(t.mean_effect, 0.31);
  assert.match(t.reason, /^Yes: all 3 reported effects are positive, and their mean is \+0\.31 standard deviations\. .*unweighted mean/);
  assert.ok(t.brief!.length <= 80);
  const w = suppliedSynthesis("Research synthesis on 2026-12-20: Studies of remote work: productivity +5% (2021), +3% (2022), +4% (2023), all versus office baseline. Synthesise the direction and average productivity change in percent. Give average_pct as a number.")!;
  assert.deepEqual([w.mean_effect, w.direction], [4, "positive"]);
  assert.match(w.reason, /mean is \+4%/);
  assert.equal(suppliedSynthesis("Studies report -2% and +3% on average?")!.direction, "mixed");
});

test("the larger pre-registered trial carries more weight, and an even contest is not settled", () => {
  const q = "Two trials of a supplement: trial A (n=40) finds benefit, trial B (n=2,000, pre-registered) finds no effect. Which trial should carry more weight in a synthesis, A or B?";
  assert.match(suppliedSynthesis(q)!.reason, /^Trial B should carry more weight: it has 2,000 participants against 40 and was pre-registered\. It finds no effect/);
  assert.equal(suppliedSynthesis(q.replace("n=2,000, pre-registered", "n=45")), null);
  assert.equal(suppliedSynthesis(q.replace("(n=40)", "(n=40, pre-registered)").replace("n=2,000, pre-registered", "n=2,000")), null);
});

test("a question about published studies is still searched", () => {
  assert.equal(suppliedSynthesis("Synthesize findings across multiple studies on Mediterranean diet and cardiovascular risk."), null);
  assert.equal(suppliedSynthesis("Summarise studies published 2020-01-05 to 2021-02-06 on the average effect of COVID-19."), null);
});
