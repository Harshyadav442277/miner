import { test } from "node:test";
import assert from "node:assert/strict";
import { aboutClaim, withRating, type FactCheckResult } from "../src/factcheck";

// G423, 2026-12-05 audit: "Albert Einstein failed math in school" cited Wikipedia's "Landon School" as the reference.

const judged = { rating: "False" as const, basis: "knowledge" as const, quote: null, reasoning: "Einstein excelled in mathematics from a young age." };
const base = (claim: string, title: string, evidence: string): FactCheckResult => ({ claim, verdict: "contradicted", confidence: 0.5, source: "Wikipedia",
  source_url: `https://en.wikipedia.org/wiki/${title.replace(/ /g, "_")}`, evidence, evidence_full: evidence, reason: "", checked_at: "2026-12-05T00:00:00Z", title } as FactCheckResult);

test("an article that never mentions what the claim names is not cited", () => {
  const claim = "Albert Einstein failed math in school";
  assert.equal(aboutClaim(claim, "Landon School is a private school in Bethesda, Maryland."), false);
  assert.equal(aboutClaim("humans only use 10 percent of their brains", "Boltzmann brain"), true, "a claim that names nothing is not gated");
  const out = withRating(base(claim, "Landon School", "Landon School is a private school in Bethesda, Maryland."), judged, "Landon School");
  assert.equal(out.source_url, null);
  assert.equal(out.evidence, null);
  assert.match(out.reason, /no reference article/);
  assert.doesNotMatch(out.reason, /Landon/);
});

test("an article about the subject stays cited even when it does not state the claim", () => {
  const claim = "The Great Wall of China is visible from space with the naked eye";
  const text = "Artificial structures visible from space. The Great Wall of China is often claimed to be visible from the Moon.";
  const out = withRating(base(claim, "Artificial structures visible from space", text), judged, "Artificial structures visible from space");
  assert.match(out.source_url ?? "", /Artificial_structures_visible_from_space/);
  assert.match(out.reason, /Wikipedia's article "Artificial structures visible from space"/);
});

test("an article that shares only one of the claim's names is not its reference (audit 2026-12-05)", () => {
  const claim = "Sydney is the capital of Australia";
  assert.equal(aboutClaim(claim, "Capital punishment in Australia Capital punishment in Australia was abolished in 1985."), false);
  assert.equal(aboutClaim(claim, "Canberra Canberra is the capital of Australia. Sydney is the largest city."), true);
  assert.equal(aboutClaim("The Great Wall of China is visible from space", "Artificial structures visible from space The Great Wall of China is often cited."), true);
});
