/** Web search as asked of production on 2026-12-09 (build 68a1f8ee). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { DANGLING } from "../src/clause";
import { sentenceBrief } from "../src/intent-fields";

test("a brief never ends on a possessive", () => {
  // Production brief: "Andrea Kimi Antonelli won the 2026 Formula One World Championship drivers'." (G484).
  const f1 = "Andrea Kimi Antonelli won the 2026 Formula One World Championship drivers' title, which ended on 2026-12-06, as Wikidata records it.";
  assert.doesNotMatch(sentenceBrief(f1), /['’]\.?$|['’]s\.?$/);
  assert.equal(sentenceBrief(f1), "Andrea Kimi Antonelli won the 2026 Formula One World Championship.");
  for (const end of ["the drivers'", "Antonelli's", "the league’s"]) assert.match(`won ${end}`, DANGLING, end);
  // A quoted title is not a possessive.
  for (const end of ["the novel 'Dune'", "Sinner"]) assert.doesNotMatch(`won ${end}`, DANGLING, end);
});
