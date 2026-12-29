import { test } from "node:test";
import assert from "node:assert/strict";
import { cutBodies, served } from "../src/envelope";

// Four routes are served short since 2026-12-28 (src/short-answers.ts); `detail=full` and every answer with no result are whole.
const receipt = { id: "r", upstream: [] };
const base = { answer: "a", checked_at: "t", confidence: 0.9, reason: "long", receipt };

const CASES: [string, Record<string, unknown>, string[]][] = [
  ["/research", { ...base, verdict: "evidence", brief: "b", source_count: 5, sources: ["1", "2", "3", "4", "5"], trials: [], citations: [] },
    ["answer", "brief", "checked_at", "citations", "source_count", "sources", "summary", "trials", "verdict"]],
  ["/security-review", { ...base, verdict: "Insecure", vulnerability_count: 5, issues: ["a", "b", "c", "d"], source: "OSV", findings: [] },
    ["answer", "checked_at", "issues", "source", "summary", "verdict", "vulnerability_count"]],
  ["/headlines", { ...base, verdict: "headlines", topic: "x", top_headline: "h1", headlines: [1, 2, 3, 4].map((i) => ({ title: `h${i}`, source: "s" })), urls: ["1", "2", "3", "4"], window: "w" },
    ["answer", "checked_at", "headlines", "summary", "top_headline", "topic", "urls", "verdict", "window"]],
  ["/vuln-triage", { ...base, excluded: [{ cve_id: "CVE-2", why: "rejected" }], verdict: "ranked", cve_id: "CVE-1", cvss_base_score: 10, priority_order: ["CVE-1"], findings: [] },
    ["answer", "checked_at", "cve_id", "cvss_base_score", "excluded", "findings", "priority_order", "sources", "summary", "verdict"]],
];

for (const [path, body, keys] of CASES) {
  test(`${path}: the default answer is short, its keys in order; detail=full is whole`, () => {
    const out = served(path, body) as Record<string, unknown>;
    assert.deepEqual(Object.keys(out), keys);
    assert.equal(out.summary, "a");
    assert.ok(cutBodies.has(out));
    assert.deepEqual(served(path, body, true), body);
  });
  test(`${path}: an answer with no result, or an error, is never cut`, () => {
    for (const b of [{ ...body, verdict: "unknown" }, { ...body, error: "upstream_unavailable" }]) assert.deepEqual(served(path, b), b);
  });
}

test("lists are cut to three, and headlines to their titles", () => {
  const [, body] = CASES[2]!;
  const out = served("/headlines", body) as { headlines: string[]; urls: string[] };
  assert.deepEqual(out.headlines, ["h1", "h2", "h3"]);
  assert.equal(out.urls.length, 3);
});

test("a model-written review says so, and an advisory lookup names OSV", () => {
  const [, body] = CASES[1]!;
  const model = served("/security-review", { ...body, source: "Groq-hosted language model review" }) as Record<string, unknown>;
  assert.equal(model.model_written, true);
  assert.equal(model.source, undefined);
  assert.equal((served("/security-review", { ...body, source: "OSV.dev (GitHub Advisory Database)" }) as Record<string, unknown>).source, "OSV");
});

test("research serves every trial and citation it read, and still leaves the long reason under detail=full", () => {
  const [, body] = CASES[0]!;
  const trials = [1, 2, 3, 4].map((i) => ({ id: `NCT0000000${i}`, title: `t${i}` }));
  const citations = [1, 2, 3, 4].map((i) => ({ title: `c${i}`, year: 2020 }));
  const out = served("/research", { ...body, trials, citations }) as Record<string, unknown>;
  assert.deepEqual([out.trials, out.citations], [trials, citations]);
  for (const k of ["reason", "receipt", "confidence"]) assert.ok(!(k in out), k);
});

test("triage serves each finding with the fields the manifest names, and none of the others", () => {
  const [, body] = CASES[3]!;
  const row = { rank: 1, cve_id: "CVE-1", remediate: "within 3 days", days: 3, forensic_triage: true, at_latest: "within 14 days", cvss_base_score: 10, cvss_version: "3.1",
    known_exploited: true, ransomware_use: true, epss_probability: 0.9 };
  const out = served("/vuln-triage", { ...body, excluded: [], findings: [{ ...row, severity: "critical", epss_percentile: 1, internet_facing: null, critical_asset: false, automatable: true }] }) as Record<string, unknown>;
  assert.deepEqual(out.findings, [row]);
  assert.deepEqual(out.excluded, []);
  assert.equal(Object.keys(out)[0], "answer");
});
