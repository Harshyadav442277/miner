/** Web search as asked of production on 2026-12-09 (build 68a1f8ee). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { DANGLING } from "../src/clause";
import { sentenceBrief } from "../src/intent-fields";
import { headlineSentence } from "../src/websearch";

test("a brief never ends on a possessive", () => {
  // Production brief: "Andrea Kimi Antonelli won the 2026 Formula One World Championship drivers'." (G484).
  const f1 = "Andrea Kimi Antonelli won the 2026 Formula One World Championship drivers' title, which ended on 2026-12-06, as Wikidata records it.";
  assert.doesNotMatch(sentenceBrief(f1), /['’]\.?$|['’]s\.?$/);
  assert.equal(sentenceBrief(f1), "Andrea Kimi Antonelli won the 2026 Formula One World Championship.");
  for (const end of ["the drivers'", "Antonelli's", "the league’s"]) assert.match(`won ${end}`, DANGLING, end);
  // A quoted title is not a possessive.
  for (const end of ["the novel 'Dune'", "Sinner"]) assert.doesNotMatch(`won ${end}`, DANGLING, end);
});

test("a model sentence about what the headlines cover is no answer, and is not cut into a fragment", () => {
  // Production leads: "On the 2026 Super Bowl but do not state the winner.", "On the 2026 Nobel Prize in Physics and a lecture by
  // Francis Halzen.", "Who earned the most prize money at the 2026 Tour de France." The model wrote "Headlines report on ..." and the
  // preamble was cut off, leaving the rest as the answer.
  for (const raw of ["Headlines report on the 2026 Super Bowl but do not state the winner.",
    "The headlines report on the 2026 Nobel Prize in Physics and a lecture by Francis Halzen.",
    "Reports cover who earned the most prize money at the 2026 Tour de France.",
    "The reports discuss whether the Bank of England will cut rates.",
    "Coverage focuses on the 2026 Nobel Prize in Chemistry."]) {
    assert.equal(headlineSentence(raw), null, raw);
  }
  // A reported clause is still the answer, with the preamble removed.
  assert.equal(headlineSentence("Headlines report that Jannik Sinner won the 2026 Wimbledon title."), "Jannik Sinner won the 2026 Wimbledon title.");
  assert.equal(headlineSentence("Reports say the Fed held rates at 3.75-4.00%."), "The Fed held rates at 3.75-4.00%.");
});
