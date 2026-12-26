import { test } from "node:test";
import assert from "node:assert/strict";
import { researchConcepts } from "../src/research";

test("a does-X-help-Y question is read as its two subjects", () => {
  assert.deepEqual(researchConcepts("Does intermittent fasting help with weight loss?").concepts, ["intermittent fasting", "weight loss"]);
  assert.deepEqual(researchConcepts("Can vitamin D prevent respiratory infections?").concepts, ["vitamin D", "respiratory infections"]);
});
