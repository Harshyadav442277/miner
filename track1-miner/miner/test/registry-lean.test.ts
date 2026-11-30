import { test } from "node:test";
import assert from "node:assert/strict";
import { served } from "../src/envelope";

const found = {
  answer: "BARCLAYS BANK PLC is active.", subject: "Barclays Bank PLC", not_in_sources: ["directors and officers"],
  sources: ["https://search.gleif.org/#/record/G5GSEF7VJP5I7OUK5573"], verdict: "found", confidence: 0.92,
  legal_name: "BARCLAYS BANK PLC", lei: "G5GSEF7VJP5I7OUK5573", entity_status: "ACTIVE", lei_registration_status: "ISSUED",
  jurisdiction: "GB", legal_form: "Public Limited Company", company_number: "01026167", register: "Companies House",
  registered_address: "1 CHURCHILL PLACE", registered_agent: null, headquarters_address: "1 CHURCHILL PLACE",
  incorporated: "1971-10-04", other_names: [], direct_parent: { name: "BARCLAYS PLC", lei: "213800LBQA1Y9L22JB70" },
  ultimate_parent: null, us_filer: null, other_candidates: [{ name: "X", lei: "Y", jurisdiction: "GB", status: "ACTIVE" }],
  reason: "long", active: true, registration_id: "01026167", checked_at: "t", receipt: { id: "r" },
};

test("a registry answer is served with the company facts only; detail=full keeps every field", () => {
  const lean = served("/company-registry", found, false) as Record<string, unknown>;
  assert.deepEqual(Object.keys(lean), ["answer", "verdict", "subject", "active", "legal_name", "lei", "entity_status", "jurisdiction",
    "legal_form", "company_number", "registration_id", "register", "registered_address", "headquarters_address", "incorporated",
    "direct_parent", "sources", "checked_at"]);
  assert.deepEqual(served("/company-registry", found, true), found);
});

test("a not_found registry answer keeps its verdict, subject, sources and time", () => {
  const nf = { answer: "No register record.", subject: "Acme", verdict: "not_found", confidence: 0.6, reason: "r",
    sources: ["https://search.gleif.org/#/record/X"], not_in_sources: ["d"], checked_at: "t", receipt: { id: "r" } };
  assert.deepEqual(served("/company-registry", nf, false),
    { answer: "No register record.", verdict: "not_found", subject: "Acme", sources: ["https://search.gleif.org/#/record/X"], checked_at: "t" });
});

test("an unknown or failed registry answer keeps every field", () => {
  const unknown = { answer: "a", verdict: "unknown", error: "upstream_unavailable", reason: "r", confidence: 0, checked_at: "t" };
  assert.deepEqual(served("/company-registry", unknown, false), unknown);
  assert.deepEqual(served("/company-registry", { ...unknown, verdict: "unknown", error: undefined }, false), { ...unknown, error: undefined });
});
