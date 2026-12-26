import { test } from "node:test";
import assert from "node:assert/strict";
import { requestedLists, withCoverage, type SanctionsResult } from "../src/sanctions";
import { sanctionsIntentFields } from "../src/intent-fields";

const result: SanctionsResult = {
  subject: "Example Widgets Limited", subject_type: "entity", dob_year: null, verdict: "no_match",
  confidence: 0.85, reason: "No match", matches: [], closest: null, lists_not_checked: ["EU Financial Sanctions Consolidated List"],
  lists_checked: requestedLists("OFAC, UN and UK").map(list => ({ list, published: "2026-12-17", entries: 150 })),
};
test("a skipped EU list cannot yield a negative clearance in any scored field", () => {
  const wanted = requestedLists("Screen Example Widgets Limited against OFAC, EU, UK and UN sanctions lists");
  assert.equal(wanted.length, 5);
  const r = sanctionsIntentFields(withCoverage(result, wanted));
  assert.deepEqual([r.matched, r.verdict, r.confidence, r.match_score], [null, "unknown", 0, null]);
  assert.match(r.reason, /EU Financial/);
  assert.equal(withCoverage({ ...result, verdict: "match" }, wanted).verdict, "match");
  assert.equal(withCoverage(result, requestedLists("against UN")).verdict, "no_match");
});
test("specific lists, non-SDN and names are distinguished", () => {
  assert.deepEqual(requestedLists("Screen Kim Jong Un against OFAC SDN"), ["OFAC SDN"]);
  assert.deepEqual(requestedLists("OFAC non-SDN"), ["OFAC Consolidated (non-SDN)"]);
  assert.deepEqual(requestedLists("all supported lists").length, 5);
  assert.equal(withCoverage({ ...result, subject_type: "wallet" }, requestedLists("UK")).verdict, "unknown");
});
