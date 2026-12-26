import assert from "node:assert/strict";
import { test } from "node:test";
import { statedFinding } from "../src/research";

// Europe PMC core abstracts carry headings as <h4>…</h4> or <b>…</b> (read 2026-12-25).
test("an abstract's own finding is read from its conclusion heading or its result sentence", () => {
  assert.equal(statedFinding("Low certainty.<h4>Conclusion</h4>Intermittent fasting may reduce hepatic steatosis in adults with MASLD. Current evidence does not establish superiority."),
    "Intermittent fasting may reduce hepatic steatosis in adults with MASLD.");
  assert.equal(statedFinding("We studied 40 adults. Fasting improved insulin sensitivity independently of weight loss. Further work is planned."),
    "Fasting improved insulin sensitivity independently of weight loss.");
  assert.equal(statedFinding("This review discusses the topic. It is organised in three parts."), null);
  assert.equal(statedFinding(""), null);
});
