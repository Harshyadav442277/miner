import { test } from "node:test";
import assert from "node:assert/strict";
import { refersElsewhere } from "../src/dangling";

test("a brief that points at text it is not followed by is not an answer (audit 2026-12-05)", () => {
  assert.equal(refersElsewhere("Several papers on CRISPR base editing are listed above."), true);
  assert.equal(refersElsewhere("The studies are described below."), true);
  assert.equal(refersElsewhere("See above for the full list."), true);
  assert.equal(refersElsewhere("Vitamin D modestly reduces fractures in institutionalised adults."), false);
  assert.equal(refersElsewhere("The papers above the fold were retracted."), false, "only a pointer to a list counts");
});
