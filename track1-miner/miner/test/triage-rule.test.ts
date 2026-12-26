import { test } from "node:test";
import assert from "node:assert/strict";
import { byCallerRule, callerRule, nameToCve } from "../src/triage-rule";
import { findings } from "../src/vuln-findings";
import type { TriageResult } from "../src/vuln-triage";

const Q = "CVE-2023-4703 (CVSS 7.5) on the lab workstation, downtime 3500 USD an hour; CVE-2023-36573 (CVSS 7.3) on the badge printer, downtime 800 USD an hour; "
  + "CVE-2025-24201 (CVSS 10.0) on the VPN gateway, downtime 200 USD an hour. We triage on score multiplied by what an hour of downtime costs. Which comes first, second, third?";

test("a flaw's common name is read as its CVE, and never twice", () => {
  assert.deepEqual(findings(nameToCve("Is log4shell exploited? We run it on an internet-facing API")).map((f) => f.cve_id), ["CVE-2021-44228"]);
  assert.equal(nameToCve("Log4Shell (CVE-2021-44228)"), "Log4Shell (CVE-2021-44228)");
  assert.deepEqual(findings(nameToCve("CitrixBleed 2 or Heartbleed first?")).map((f) => f.cve_id), ["CVE-2025-5777", "CVE-2014-0160"]);
  assert.deepEqual(findings(nameToCve("Which of our servers first?")), []);
});

test("the caller's own rule is computed from the figures given", () => {
  assert.deepEqual(callerRule(Q)!.map((r) => [r.cve_id, r.product]), [["CVE-2023-4703", 26250], ["CVE-2023-36573", 5840], ["CVE-2025-24201", 2000]]);
  assert.equal(callerRule("Rank CVE-2023-4703 (CVSS 7.5) and CVE-2025-24201 (CVSS 10.0)"), null);
  assert.equal(callerRule("Rank CVE-2023-4703 (CVSS 7.5, $5 an hour) and CVE-2025-24201 by score times downtime cost"), null);
});

test("the caller's order leads, with the arithmetic, the NVD's own score and known exploitation beside it", () => {
  const f = (cve_id: string, score: number, exploited: boolean) => ({ rank: 0, cve_id, cvss_base_score: score, known_exploited: exploited }) as unknown as TriageResult["findings"][0];
  const base = { cve_id: "CVE-2025-24201", cvss_base_score: 10, priority_order: ["CVE-2025-24201", "CVE-2023-4703", "CVE-2023-36573"], verdict: "ranked", confidence: 0.95, reason: "x",
    findings: [f("CVE-2025-24201", 10, true), f("CVE-2023-4703", 6.1, false), f("CVE-2023-36573", 7.3, false)] } as TriageResult;
  const r = byCallerRule(base, callerRule(Q)!);
  assert.deepEqual(r.priority_order, ["CVE-2023-4703", "CVE-2023-36573", "CVE-2025-24201"]);
  assert.equal(r.findings[0]!.rank, 1);
  assert.match(r.reason, /^By your rule, .* fix CVE-2023-4703 first: 1\) CVE-2023-4703, 7\.5 x 3,500 = 26,250; 2\)/);
  assert.match(r.reason, /the NVD scores CVE-2023-4703 6\.1, not 7\.5/);
  assert.match(r.reason, /CVE-2025-24201 is in CISA's exploited catalogue\. CISA's BOD 26-04 timelines would put CVE-2025-24201 first\./);
});
