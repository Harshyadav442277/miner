import { test } from "node:test";
import assert from "node:assert/strict";
import { LEAN_WITHOUT_LICENSING, served } from "../src/envelope";

test("a chat answer leaves source, confidence and the receipt to detail=full and keeps the mapped brief and reason", () => {
  const b = { answer: "a", brief: "b", reply: "r", reason: "x", verdict: "Yes", source: "Groq", confidence: 0.8, checked_at: "t", receipt: { id: "r" } };
  assert.deepEqual(served("/chat", b, false), { answer: "a", brief: "b", reply: "r", reason: "x", verdict: "Yes", checked_at: "t" });
  assert.deepEqual(served("/chat", b, true), b);
  assert.deepEqual(served("/chat", { ...b, error: "upstream_unavailable" }, false), { ...b, error: "upstream_unavailable" });
});

test("a web answer leaves the receipt, articles and duplicate briefs to detail=full and keeps brief and sources", () => {
  const b = { answer: "a", brief: "b", direct_answer: "b", brief_basis: "m", reason: "x", articles: [{ url: "u" }], sources: ["u"],
    background: null, verdict: "answered", confidence: 0.8, checked_at: "t", receipt: { id: "r" } };
  assert.deepEqual(served("/web-search", b, false),
    { answer: "a", brief: "b", reason: "x", sources: ["u"], background: null, verdict: "answered", checked_at: "t" });
  assert.deepEqual(served("/web-search", b, true), b);
});

test("only chat, web and fact check leave the licensing block out of the default answer", () => {
  assert.deepEqual([...LEAN_WITHOUT_LICENSING].sort(), ["/chat", "/fact-check", "/sanctions-screen", "/web-search"]);
});

test("a fact check keeps its verdict, evidence and sources and leaves the metadata to detail=full", () => {
  const b = { answer: "False.", claim: "c", verdict: "False", rating: "False", evidence: "e", reason: "r", sources: ["u"], source_url: "u",
    source: "Wikipedia", reasoning: "False.", rating_basis: "evidence", verdict_detail: "refuted", confidence: 0.85, checked_at: "t", receipt: { id: "x" } };
  assert.deepEqual(served("/fact-check", b, false),
    { answer: "False.", claim: "c", verdict: "False", rating: "False", evidence: "e", reason: "r", sources: ["u"], source_url: "u", checked_at: "t" });
  assert.deepEqual(served("/fact-check", b, true), b);
});
