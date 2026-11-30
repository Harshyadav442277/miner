import { test } from "node:test";
import assert from "node:assert/strict";
import { auditProse, normaliseAuditFindings, proseFix } from "../src/genai";
import { served } from "../src/envelope";

test("a fix is a sentence: pasted code is dropped", () => {
  assert.equal(proseFix("Update the balance before the call."), "Update the balance before the call.");
  assert.equal(proseFix("Add an owner check, e.g.\n```solidity\nrequire(msg.sender == owner);\n```"), "Add an owner check");
  assert.equal(proseFix("function wd(uint a) public {\n b -= a;\n}"), "");
});

test("the summary names every finding's class, function, severity, cause and fix", () => {
  const f = normaliseAuditFindings([
    { class: "access control", function: "kill()", severity: "high", issue: "Anyone can destroy the contract", fix: "Require the owner." },
    { class: "reentrancy", function: "wd", severity: "critical", issue: "The call precedes the update.", fix: "" },
  ]);
  assert.equal(auditProse(f, "Critical"),
    "Overall risk: Critical. Reentrancy in wd() (critical): The call precedes the update. Access control in kill() (high): Anyone can destroy the contract. Fix: Require the owner.");
});

test("an audit answers lean by default and in full when asked; an error keeps everything", () => {
  const body = { answer: "a", verdict: "High", source: "Groq (x)", confidence: 0.8, checked_at: "t", receipt: { id: "1" } };
  assert.deepEqual(served("/contract-audit", body, false), { answer: "a", verdict: "High", source: "language model (Groq)", checked_at: "t" });
  assert.deepEqual(served("/contract-audit", body, true), body);
  assert.deepEqual(served("/contract-audit", { ...body, error: "no_source" }, false), { ...body, error: "no_source" });
  assert.deepEqual(served("/ssl-check", body, false), body);
});
