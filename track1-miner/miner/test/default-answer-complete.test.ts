import { test } from "node:test";
import assert from "node:assert/strict";
import { served } from "../src/envelope";

// Until 2026-12-05 six routes were served with fields cut to fit a judge adapter's reading window. The owner's decision:
// quality for buyers over the leaderboard. These tests pin the reverse: the default answer is the whole answer.
// One exception since 2026-12-27, also the owner's: /sanctions-screen is short unless `detail=full` (sanctions-answer.test.ts).

const receipt = { id: "r", upstream: [{ url: "https://example.org", status: 200 }] };

test("a chat answer keeps its source, confidence and receipt", () => {
  const b = { answer: "a", brief: "b", reply: "r", reason: "x", verdict: "Yes", source: "Groq", confidence: 0.8, checked_at: "t", receipt };
  assert.deepEqual(served("/chat", b), b);
});

test("a web answer keeps its confidence, articles, direct answer, basis and receipt", () => {
  const b = { answer: "a", brief: "b", direct_answer: "b", brief_basis: "m", reason: "x", articles: [{ url: "u" }], sources: ["u"],
    background: null, verdict: "answered", confidence: 0.8, checked_at: "t", receipt };
  assert.deepEqual(served("/web-search", b), b);
});

test("a fact check keeps its confidence, reasoning, rating basis, source name and receipt", () => {
  const b = { answer: "False.", claim: "c", verdict: "False", rating: "False", evidence: "e", reason: "r", sources: ["u"], source_url: "u",
    source: "Wikipedia", reasoning: "False.", rating_basis: "evidence", verdict_detail: "refuted", confidence: 0.85, checked_at: "t", receipt };
  assert.deepEqual(served("/fact-check", b), b);
});

test("a registry answer keeps its confidence, reason, EDGAR filer, other candidates, gaps and receipt", () => {
  const b = {
    answer: "BARCLAYS BANK PLC is active.", subject: "Barclays Bank PLC", not_in_sources: ["directors and officers"],
    sources: ["https://search.gleif.org/#/record/G5GSEF7VJP5I7OUK5573"], verdict: "found", confidence: 0.92,
    legal_name: "BARCLAYS BANK PLC", lei: "G5GSEF7VJP5I7OUK5573", entity_status: "ACTIVE", lei_registration_status: "ISSUED",
    jurisdiction: "GB", legal_form: "Public Limited Company", company_number: "01026167", register: "Companies House",
    registered_address: "1 CHURCHILL PLACE", registered_agent: null, headquarters_address: "1 CHURCHILL PLACE",
    incorporated: "1971-10-04", other_names: [], direct_parent: { name: "BARCLAYS PLC", lei: "213800LBQA1Y9L22JB70" },
    ultimate_parent: null, us_filer: null, other_candidates: [{ name: "X", lei: "Y", jurisdiction: "GB", status: "ACTIVE" }],
    reason: "long", active: true, registration_id: "01026167", checked_at: "t", receipt,
  };
  assert.deepEqual(served("/company-registry", b), b);
  const nf = { answer: "No register record.", subject: "Acme", verdict: "not_found", confidence: 0.6, reason: "r",
    sources: ["https://search.gleif.org/#/record/X"], not_in_sources: ["d"], checked_at: "t", receipt };
  assert.deepEqual(served("/company-registry", nf), nf);
});

test("a contract audit keeps its confidence and receipt, and names the language model as its source", () => {
  const b = { answer: "a", verdict: "High", summary: "s", findings: [], finding_count: 0, confidence: 0.7, checked_at: "t", receipt };
  assert.deepEqual(served("/contract-audit", b), { ...b, source: "language model (Groq)" });
  assert.deepEqual(served("/contract-audit", { ...b, source: "own" }), { ...b, source: "own" });
  assert.deepEqual(served("/contract-audit", { ...b, error: "no_source" }), { ...b, error: "no_source" });
});

test("no route is served with a key removed (a guard against trimming a reply to fit a scorer)", () => {
  const body = { answer: "a", verdict: "v", confidence: 0.5, reason: "r", source: "s", sources: ["u"], licensing: { x: 1 }, receipt,
    matched: true, name: "n", subject: "n", matches: [{ list: "OFAC SDN" }], lists_checked: [{ list: "OFAC SDN", entries: 1 }],
    lists_not_checked: [], checked_at: "t" };
  for (const path of ["/chat", "/web-search", "/fact-check", "/company-registry", "/contract-audit", "/ssl-check", "/cve", "/macro"]) {
    const out = served(path, body) as Record<string, unknown>;
    for (const k of Object.keys(body)) assert.ok(k in out, `${path} dropped ${k}`);
  }
});
